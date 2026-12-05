import { action, controlSize, fontSize, spacing, statusPalette, surface, text } from '@dawatrace/shared/design-system/index.js';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Image, Modal, NativeModules, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View,
  type TextInputProps,
} from 'react-native';

import { readableColumn } from '../components/tibatrace/layout';
import { useSingleSubmission } from '../components/tibatrace/useSingleSubmission';

const BASE = '/api/pos/dispensing/intake/';
const TYPES = ['ACUTE', 'REPEAT', 'CHRONIC', 'CONTROLLED', 'DISCHARGE', 'EMERGENCY', 'VETERINARY', 'INTERNAL'];
const OUTCOMES = ['APPROVED', 'APPROVED_WITH_COUNSELLING', 'INTERVENTION_REQUIRED', 'PRESCRIBER_CONTACT_REQUIRED', 'PATIENT_CONTACT_REQUIRED', 'REJECTED', 'ON_HOLD'];
type Choice = { id: string; name: string; unit?: string };
type SearchKind = 'patients' | 'practitioners' | 'products';
type IntakeOptions = {
  branch: Choice;
  capabilities: Partial<Record<'receive' | 'upload' | 'read_documents' | 'validate' | 'review' | 'verify' | 'open_episode', boolean>>;
  upload_notice: string;
  patients: Choice[];
  practitioners: Choice[];
  products: Choice[];
  stores: Choice[];
  orders: { id: string; order_number: string; total: string }[];
  feeds: { code: string; available: boolean; message: string }[];
  max_file_bytes: number;
  max_total_bytes: number;
  max_files: number;
};
type Attachment = { name: string; content_type: string; content_base64: string; size_bytes: number };
type SourceDocument = Omit<Attachment, 'content_base64'> & { id: string; malware_scan_status?: string };
type Prescription = {
  id: string; reference: string; patient_name: string; patient_number: string; prescriber_name: string;
  prescription_date: string; status: string; legal_state: string; clinical_state: string; verification_state: string;
  may_confirm_paper_signature?: boolean;
  items?: { medicine: string; quantity: string; unit: string; directions: string; route?: string }[];
  documents?: SourceDocument[];
  legal_findings?: { code: string; message: string }[];
  clinical_findings?: { id: string; severity: string; explanation: string; resolution_status: string }[];
};
type Picker = { title: string; kind?: SearchKind; choices: Choice[]; select: (choice: Choice) => void };
type Line = { id: number; sku?: Choice; quantity: string; directions: string; route: string };
type IntakeCommand = { path: string; key: string; fields: Record<string, unknown> };
type Mode = 'inbox' | 'receive' | 'detail';

class IntakeError extends Error {
  constructor(message: string, readonly status: number) { super(message); }
}

function messages(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (value && typeof value === 'object') return Object.values(value).flatMap(messages);
  return [];
}

function wording(value: string) {
  return value.toLowerCase().replace(/_/g, ' ').replace(/^./, first => first.toUpperCase());
}

function newKey() {
  // The backend scopes this key to the actor, branch and device and hashes the request.
  return `android-rx-${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function nextLine(id: number): Line { return { id, quantity: '', directions: '', route: '' }; }

export function PrescriptionIntakeScreen({ apiFetch, deviceId, onBack, onEpisodeOpened }: {
  readonly apiFetch: typeof fetch;
  readonly deviceId: string;
  readonly onBack: () => void;
  readonly onEpisodeOpened: (id: string) => Promise<void>;
}) {
  const [mode, setMode] = useState<Mode>('inbox');
  const [options, setOptions] = useState<IntakeOptions | null>(null);
  const [prescriptions, setPrescriptions] = useState<Prescription[]>([]);
  const [selected, setSelected] = useState<Prescription | null>(null);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [picker, setPicker] = useState<Picker | null>(null);
  const [preview, setPreview] = useState<Attachment | null>(null);
  const [source, setSource] = useState<Choice | null>(null);
  const [patient, setPatient] = useState<Choice | null>(null);
  const [prescriber, setPrescriber] = useState<Choice | null>(null);
  const [type, setType] = useState<Choice | null>(null);
  const [reference, setReference] = useState('');
  const [date, setDate] = useState('');
  const [notes, setNotes] = useState('');
  const [original, setOriginal] = useState(false);
  const [files, setFiles] = useState<Attachment[]>([]);
  const [lines, setLines] = useState<Line[]>([nextLine(0)]);
  const nextLineId = useRef(1);
  const [outcome, setOutcome] = useState<Choice | null>(null);
  const [rationale, setRationale] = useState('');
  const [signatureChecked, setSignatureChecked] = useState(false);
  const [store, setStore] = useState<Choice | null>(null);
  const [order, setOrder] = useState<Choice | null>(null);
  const [uncertain, setUncertain] = useState<IntakeCommand | null>(null);
  const [canRetry, setCanRetry] = useState(false);
  const { submit, submitting } = useSingleSubmission();
  const suffix = `?device_id=${encodeURIComponent(deviceId)}`;

  const read = useCallback(async <T,>(path: string, fields?: Record<string, unknown>): Promise<T> => {
    const response = await apiFetch(path, fields ? {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ device_id: deviceId, ...fields }),
    } : {});
    const data: unknown = await response.json().catch(() => null);
    if (!response.ok) {
      throw new IntakeError(messages(data).join(' ') || 'The prescription action could not be completed.', response.status);
    }
    if (data === null) throw new Error('TibaTrace returned an incomplete response.');
    return data as T;
  }, [apiFetch, deviceId]);

  function run(operation: () => Promise<void>) {
    void submit(async () => {
      setNotice('');
      try {
        await operation();
      } catch (error) {
        setNotice(error instanceof Error ? error.message : 'The prescription action could not be completed.');
      }
    });
  }

  const loadInbox = useCallback(async (search = '') => {
    const [nextOptions, rows] = await Promise.all([
      read<IntakeOptions>(`${BASE}options/${suffix}`),
      read<Prescription[]>(`${BASE}${suffix}&q=${encodeURIComponent(search)}`),
    ]);
    setOptions(nextOptions);
    setPrescriptions(rows);
  }, [read, suffix]);

  useEffect(() => {
    void loadInbox().catch((error: Error) => setNotice(error.message));
  }, [loadInbox]);

  function showDetail(record: Prescription) {
    setSelected(record);
    setPreview(null);
    setOutcome(null);
    setRationale('');
    setSignatureChecked(false);
    setStore(null);
    setOrder(null);
    setMode('detail');
  }

  function receive(record: Prescription) {
    setUncertain(null);
    setCanRetry(false);
    setReference('');
    setOriginal(false);
    setPatient(null);
    setPrescriber(null);
    setDate('');
    setType(null);
    setNotes('');
    setSource(null);
    setLines([nextLine(nextLineId.current++)]);
    setFiles([]);
    setPrescriptions(rows => [record, ...rows.filter(row => row.id !== record.id)]);
    showDetail(record);
  }

  async function send(command: IntakeCommand) {
    try {
      const record = await read<Prescription>(command.path, { idempotency_key: command.key, ...command.fields });
      if (!record.id) throw new Error('An intake receipt could not be confirmed.');
      receive(record);
    } catch (error) {
      if (!(error instanceof IntakeError) || error.status >= 500 || [408, 425].includes(error.status)) {
        setUncertain(command);
        setCanRetry(false);
        setNotice('The outcome is unknown. Check the original submission before trying again.');
      } else {
        setUncertain(null);
        setCanRetry(false);
        throw error;
      }
    }
  }

  function checkOriginal() {
    if (!uncertain) return;
    run(async () => {
      const result = await read<{ found: boolean; prescription: Prescription | null }>(
        `${BASE}reconcile/${suffix}&idempotency_key=${encodeURIComponent(uncertain.key)}`,
      );
      if (result.found && result.prescription) receive(result.prescription);
      else if (result.found === false) {
        setCanRetry(true);
        setNotice('No receipt was found. You can retry the original submission.');
      } else {
        setCanRetry(false);
        setNotice('The outcome is still unknown. Check again before retrying.');
      }
    });
  }

  const attachments = files.map(({ name, content_type, content_base64 }) => ({ name, content_type, content_base64 }));
  const manualValid = Boolean(patient && prescriber && type && /^\d{4}-\d{2}-\d{2}$/.test(date) &&
    (original || files.length) && lines.every(line => line.sku && /^\d{1,12}(?:\.\d{1,3})?$/.test(line.quantity.trim()) &&
      Number(line.quantity) > 0 && line.route.trim() && line.directions.trim()));
  const mayReceive = Boolean(options?.capabilities.receive && reference.trim() && (source || manualValid));

  function submitIntake() {
    if (!mayReceive || uncertain) return;
    const command: IntakeCommand = {
      path: source ? `${BASE}import/` : BASE,
      key: newKey(),
      fields: source ? { provider: source.id, reference: reference.trim(), attachments } : {
        patient: patient?.id, practitioner: prescriber?.id, prescription_number: reference.trim(), prescription_date: date,
        prescription_type: type?.id, notes: notes.trim(), original_available: original, attachments,
        items: lines.map(line => ({ sku: line.sku?.id, quantity: line.quantity.trim(), directions: line.directions.trim(), route: line.route.trim() })),
      },
    };
    run(() => send(command));
  }

  function addSource() {
    if (!options?.capabilities.upload) return;
    run(async () => {
      const remaining = options.max_total_bytes - files.reduce((sum, file) => sum + file.size_bytes, 0);
      if (remaining <= 0) throw new Error('The total attachment limit has been reached.');
      const file: Attachment | null = await NativeModules['TibaTraceSourceFile'].pick(Math.min(remaining, options.max_file_bytes));
      if (file) setFiles(previous => [...previous, file]);
    });
  }

  function chooseSearch(title: string, kind: SearchKind, select: Picker['select']) {
    setPicker({ title, kind, choices: options?.[kind] ?? [], select });
  }

  function updateLine(id: number, values: Partial<Line>) {
    setLines(previous => previous.map(line => line.id === id ? { ...line, ...values } : line));
  }

  function advance(operation: string, fields: Record<string, unknown> = {}) {
    if (!selected) return;
    run(async () => {
      const result = await read<Prescription | { episode_id: string }>(`${BASE}${selected.id}/progress/`, { operation, ...fields });
      if ('episode_id' in result) await onEpisodeOpened(result.episode_id);
      else {
        setSelected(result);
        setPrescriptions(rows => rows.map(row => row.id === result.id ? result : row));
      }
    });
  }

  const cap = options?.capabilities;
  const formDisabled = submitting || uncertain !== null;
  const verified = selected?.verification_state === 'VERIFIED';
  const legalPassed = selected?.legal_state === 'PASSED';
  const availableFeeds = options?.feeds.filter(feed => feed.available) ?? [];
  const manualSource = { id: 'PAPER', name: 'Original paper or attachment' };

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={[styles.page, readableColumn]}>
      <View style={styles.header}>
        <View style={styles.headingArea}>
          <Text style={styles.heading} accessibilityRole="header">
            {mode === 'receive' ? 'Receive prescription' : mode === 'detail' ? 'Prescription review' : 'Prescription intake'}
          </Text>
          {options ? <Text style={styles.muted}>{options.branch.name}</Text> : null}
        </View>
        <Button label={mode === 'inbox' ? 'Dispensing queue' : 'Back to inbox'} disabled={formDisabled} onPress={() => {
          if (mode === 'inbox') onBack();
          else { setMode('inbox'); setPreview(null); setNotice(''); }
        }} />
      </View>
      {notice ? <Text style={styles.notice} accessibilityLiveRegion="polite">{notice}</Text> : null}
      {mode === 'inbox' ? <>
        {cap?.receive ? <Button label="Receive prescription" primary disabled={submitting} onPress={() => { setMode('receive'); setNotice(''); }} /> : null}
        <View style={styles.card}>
          <Field label="Find a received prescription" placeholder="Reference or patient" value={query} onChangeText={setQuery}
            editable={!submitting} maxLength={100} returnKeyType="search" onSubmitEditing={() => run(() => loadInbox(query))} />
          <Button label="Search inbox" disabled={submitting} onPress={() => run(() => loadInbox(query))} />
        </View>
        {prescriptions.length === 0 ? <Text style={styles.muted}>{options ? 'No prescriptions found in this branch.' : 'Load the inbox to see received prescriptions.'}</Text> : null}
        {prescriptions.map(record => <Pressable key={record.id} accessibilityRole="button" disabled={submitting}
          onPress={() => run(async () => showDetail(await read<Prescription>(`${BASE}${record.id}/${suffix}`)))} style={styles.card}>
          <Text style={styles.sectionTitle}>{record.patient_name}</Text>
          <Text style={styles.muted}>{record.reference} · {record.prescription_date} · {wording(record.status)}</Text>
        </Pressable>)}
      </> : null}

      {mode === 'receive' ? <>
        <View style={styles.card}>
          {availableFeeds.length ? <Select label="Prescription source" value={source ?? manualSource} disabled={formDisabled}
            onPress={() => setPicker({ title: 'Prescription source', choices: [manualSource, ...availableFeeds.map(feed => ({ id: feed.code, name: wording(feed.code) }))],
              select: choice => setSource(choice.id === 'PAPER' ? null : choice) })} /> : null}
          <Field label="Original prescription reference" value={reference} onChangeText={setReference} editable={!formDisabled} maxLength={source ? 120 : 80} />
          {!source ? <>
            <Select label="Patient" value={patient} disabled={formDisabled} onPress={() => chooseSearch('Patient', 'patients', setPatient)} />
            <Select label="Prescriber" value={prescriber} disabled={formDisabled} onPress={() => chooseSearch('Prescriber', 'practitioners', setPrescriber)} />
            <Field label="Prescription date" value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" editable={!formDisabled} maxLength={10} />
            <Select label="Prescription type" value={type} disabled={formDisabled}
              onPress={() => setPicker({ title: 'Prescription type', choices: TYPES.map(id => ({ id, name: wording(id) })), select: setType })} />
          </> : null}
        </View>
        {!source ? <>
          {lines.map((line, index) => <View key={line.id} style={styles.card}>
            <Text style={styles.sectionTitle}>{lines.length === 1 ? 'Prescribed medicine' : `Prescribed medicine ${index + 1}`}</Text>
            <Select label="Medicine and pack" value={line.sku ?? null} disabled={formDisabled}
              onPress={() => chooseSearch('Medicine and pack', 'products', sku => updateLine(line.id, { sku }))} />
            <Field label="Authorised quantity" value={line.quantity} onChangeText={quantity => updateLine(line.id, { quantity })}
              keyboardType="decimal-pad" editable={!formDisabled} maxLength={16} />
            <Field label="Route as prescribed" value={line.route} editable={!formDisabled} maxLength={80}
              onChangeText={route => updateLine(line.id, { route })} />
            <Field label="Directions as prescribed" value={line.directions} multiline editable={!formDisabled} maxLength={2000}
              onChangeText={directions => updateLine(line.id, { directions })} />
            {lines.length > 1 ? <Button label="Remove medicine" disabled={formDisabled}
              onPress={() => setLines(previous => previous.filter(item => item.id !== line.id))} /> : null}
          </View>)}
          <Button label="Add another medicine" disabled={formDisabled || lines.length >= 50}
            onPress={() => { const id = nextLineId.current++; setLines(previous => [...previous, nextLine(id)]); }} />
        </> : null}
        <View style={styles.card}>
          <Text accessibilityRole="header" style={styles.sectionTitle}>Original prescription</Text>
          {!source ? <View style={styles.switchRow}>
            <Text style={styles.headingArea}>Original is available for pharmacist review</Text>
            <Switch accessibilityLabel="Original is available for pharmacist review" value={original} disabled={formDisabled} onValueChange={setOriginal} />
          </View> : null}
          {options?.upload_notice ? <Text style={styles.muted}>{options.upload_notice}</Text> : null}
          {cap?.upload ? <Button label="Attach scan, photo or PDF" disabled={formDisabled || files.length >= (options?.max_files ?? 0)} onPress={addSource} /> : null}
          {files.map((file, index) => <View key={`${file.name}:${index}`} style={styles.switchRow}>
            <Text style={styles.headingArea}>{file.name}</Text>
            <Button label="Remove" disabled={formDisabled} onPress={() => setFiles(previous => previous.filter((_, i) => i !== index))} />
          </View>)}
          {!source ? <Field label="Intake notes (optional)" value={notes} onChangeText={setNotes} editable={!formDisabled} multiline maxLength={4000} /> : null}
        </View>
        {uncertain ? <>
          <Button label="Check original submission" disabled={submitting} onPress={checkOriginal} />
          {canRetry ? <Button label="Retry original submission" primary disabled={submitting} onPress={() => run(() => send(uncertain))} /> : null}
        </> : <Button label={source ? 'Import for review' : 'Receive for review'} primary disabled={formDisabled || !mayReceive} onPress={submitIntake} />}
      </> : null}

      {mode === 'detail' && selected ? <>
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{selected.reference}</Text>
          <Text style={styles.value}>{selected.patient_name} · {selected.patient_number}</Text>
          <Text style={styles.muted}>{selected.prescriber_name} · {selected.prescription_date}</Text>
          <Text style={styles.muted}>Legal {wording(selected.legal_state)} · Clinical {wording(selected.clinical_state)} · Pharmacist {wording(selected.verification_state)}</Text>
          {selected.items?.map((item, index) => <View key={index} style={styles.divider}>
            <Text style={styles.value}>{item.medicine} · {item.quantity} {item.unit}</Text>
            <Text style={styles.muted}>{item.route ? `${item.route} · ` : ''}{item.directions}</Text>
          </View>)}
        </View>
        {selected.documents?.length ? <View style={styles.card}>
          <Text style={styles.sectionTitle}>Source documents</Text>
          {selected.documents.map(document => <View key={document.id} style={styles.divider}>
            <Text style={styles.value}>{document.name}</Text>
            {document.malware_scan_status === 'NOT_SCANNED' ? <Text style={styles.muted}>Malware scan deferred</Text> : null}
            {['image/jpeg', 'image/png'].includes(document.content_type) && cap?.read_documents ?
              <Button label="View source image" disabled={submitting} onPress={() => run(async () => setPreview(await read<Attachment>(
                `${BASE}${selected.id}/source-document/`, { document_id: document.id },
              )))} /> : document.content_type === 'application/pdf' ? <Text style={styles.muted}>Review this PDF in HQ.</Text> : null}
          </View>)}
        </View> : null}
        {selected.legal_findings?.map((finding, index) => <Text key={index} style={styles.notice}>{finding.message}</Text>)}
        {selected.clinical_findings?.map(finding => <Text key={finding.id} style={styles.notice}>
          {wording(finding.severity)} · {finding.explanation} · {wording(finding.resolution_status)}
        </Text>)}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>{verified ? 'Open dispensing episode' : 'Review and verification'}</Text>
          {!verified && cap?.validate && !legalPassed ? <>
            {selected.may_confirm_paper_signature ? <View style={styles.switchRow}>
              <Text style={styles.headingArea}>I inspected the original and confirmed the prescriber’s signature</Text>
              <Switch accessibilityLabel="Confirmed original prescriber signature" value={signatureChecked}
                disabled={submitting} onValueChange={setSignatureChecked} />
            </View> : null}
            <Button label="Run legal validation" disabled={submitting || (!!selected.may_confirm_paper_signature && !signatureChecked)}
              onPress={() => advance('validate', { confirm_paper_signature: signatureChecked })} />
          </> : null}
          {!verified && cap?.review && legalPassed && selected.clinical_state === 'NOT_STARTED' ?
            <Button label="Start clinical review" disabled={submitting} onPress={() => advance('review')} /> : null}
          {!verified && cap?.review && legalPassed && selected.clinical_state !== 'NOT_STARTED' && selected.clinical_state !== 'COMPLETED' ? <>
            <Select label="Review outcome" value={outcome} disabled={submitting}
              onPress={() => setPicker({ title: 'Review outcome', choices: OUTCOMES.map(id => ({ id, name: wording(id) })), select: setOutcome })} />
            <Field label="Clinical rationale" value={rationale} onChangeText={setRationale} multiline editable={!submitting} maxLength={4000} />
            <Button label="Record review outcome" disabled={submitting || !outcome || !rationale.trim()}
              onPress={() => advance('review', { outcome: outcome?.id, notes: rationale.trim() })} />
          </> : null}
          {!verified && cap?.verify && legalPassed && selected.clinical_state === 'COMPLETED' ?
            <Button label="Verify prescription" primary disabled={submitting} onPress={() => advance('verify', { notes: rationale.trim() })} /> : null}
          {verified && cap?.open_episode ? <>
            <Select label="Dispensing store" value={store} disabled={submitting}
              onPress={() => setPicker({ title: 'Dispensing store', choices: options?.stores ?? [], select: setStore })} />
            <Select label="Approved priced order" value={order} disabled={submitting} onPress={() => setPicker({
              title: 'Approved priced order', choices: (options?.orders ?? []).map(row => ({ id: row.id, name: `${row.order_number} · KES ${row.total}` })), select: setOrder,
            })} />
            <Button label="Open dispensing episode" primary disabled={submitting || !store || !order}
              onPress={() => advance('open_episode', { store: store?.id, order: order?.id })} />
          </> : null}
          <Button label="Refresh review" disabled={submitting} onPress={() => run(async () => {
            const [record, nextOptions] = await Promise.all([
              read<Prescription>(`${BASE}${selected.id}/${suffix}`), read<IntakeOptions>(`${BASE}options/${suffix}`),
            ]);
            setSelected(record);
            setOptions(nextOptions);
          })} />
        </View>
      </> : null}

      {picker ? <ChoiceModal picker={picker} onClose={() => setPicker(null)} onChoose={choice => { picker.select(choice); setPicker(null); }}
        onSearch={async term => {
          const results = await read<IntakeOptions>(`${BASE}options/${suffix}&q=${encodeURIComponent(term)}`);
          return picker.kind ? results[picker.kind] : picker.choices;
        }} /> : null}
      {preview ? <Modal visible transparent animationType="fade" onRequestClose={() => setPreview(null)}>
        <View style={styles.overlay}>
          <View style={styles.modal} accessibilityViewIsModal>
            <Text style={styles.sectionTitle}>{preview.name}</Text>
            <Image resizeMode="contain" accessibilityLabel="Original prescription" style={styles.preview}
              source={{ uri: `data:${preview.content_type};base64,${preview.content_base64}`, cache: 'reload' }} />
            <Button label="Close source document" onPress={() => setPreview(null)} />
          </View>
        </View>
      </Modal> : null}
    </ScrollView>
  );
}

function Button({ label, onPress, disabled, primary }: { label: string; onPress: () => void; disabled?: boolean; primary?: boolean }) {
  return <Pressable accessibilityRole="button" accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled}
    onPress={onPress} style={[styles.button, primary && styles.primary, disabled && styles.disabled]}>
    <Text style={[styles.buttonText, primary && !disabled && styles.primaryText, disabled && styles.muted]}>{label}</Text>
  </Pressable>;
}

function Select({ label, value, onPress, disabled }: { label: string; value?: Choice | null; onPress: () => void; disabled: boolean }) {
  const displayed = value ? `${value.name}${value.unit ? ` · ${value.unit}` : ''}` : 'Select';
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <Pressable style={[styles.input, styles.select, disabled && styles.disabled]} accessibilityRole="button"
      accessibilityLabel={`${label}, ${displayed}`} accessibilityState={{ disabled }} disabled={disabled} onPress={onPress}>
      <Text style={[value ? styles.value : styles.muted, styles.choiceValue]}>{displayed}</Text>
      <Text style={styles.muted} importantForAccessibility="no">⌄</Text>
    </Pressable>
  </View>;
}

function Field({ label, ...props }: TextInputProps & { label: string }) {
  return <View style={styles.field}>
    <Text style={styles.label}>{label}</Text>
    <TextInput {...props} accessibilityLabel={label} placeholderTextColor={text.secondary}
      style={[styles.input, props.multiline && styles.multiline]} />
  </View>;
}

function ChoiceModal({ picker, onClose, onChoose, onSearch }: {
  picker: Picker; onClose: () => void; onChoose: (choice: Choice) => void; onSearch: (term: string) => Promise<Choice[]>;
}) {
  const [query, setQuery] = useState('');
  const [choices, setChoices] = useState(picker.choices);
  const [notice, setNotice] = useState('');
  const { submit, submitting } = useSingleSubmission();
  function search() {
    void submit(async () => {
      setNotice('');
      try { setChoices(await onSearch(query)); }
      catch (error) { setNotice(error instanceof Error ? error.message : 'Search could not be completed.'); }
    });
  }
  return <Modal visible transparent animationType="fade" onRequestClose={onClose}>
    <View style={styles.overlay}>
      <View style={styles.modal} accessibilityViewIsModal>
        <View style={styles.header}>
          <Text accessibilityRole="header" style={[styles.sectionTitle, styles.headingArea]}>{picker.title}</Text>
          <Button label="Close" onPress={onClose} />
        </View>
        {picker.kind ? <>
          <Field label={`Search ${picker.title.toLowerCase()}`} value={query} onChangeText={setQuery} editable={!submitting}
            maxLength={100} onSubmitEditing={search} returnKeyType="search" />
          <Button label={submitting ? 'Searching…' : 'Search'} disabled={submitting} onPress={search} />
        </> : null}
        {notice ? <Text accessibilityLiveRegion="polite" style={styles.notice}>{notice}</Text> : null}
        <ScrollView keyboardShouldPersistTaps="handled" style={styles.choices}>
          {choices.length ? choices.map(choice => <Pressable key={choice.id} accessibilityRole="button"
            onPress={() => onChoose(choice)} style={styles.choice}>
            <Text style={styles.value}>{choice.name}{choice.unit ? ` · ${choice.unit}` : ''}</Text>
          </Pressable>) : <Text style={styles.muted}>{picker.kind ? 'No matches. Try another search.' : 'No records are available.'}</Text>}
        </ScrollView>
      </View>
    </View>
  </Modal>;
}

const styles = StyleSheet.create({
  page: { padding: spacing.md, gap: spacing.md, paddingBottom: spacing.xl },
  header: { flexDirection: 'row', alignItems: 'center', flexWrap: 'wrap', gap: spacing.sm },
  headingArea: { flex: 1, minWidth: 100, color: text.primary, fontSize: fontSize.body },
  heading: { color: text.primary, fontSize: fontSize.sectionTitle, fontWeight: '700' },
  sectionTitle: { color: text.primary, fontSize: fontSize.bodyLarge, fontWeight: '700' },
  muted: { color: text.secondary, fontSize: fontSize.body },
  value: { color: text.primary, fontSize: fontSize.body },
  choiceValue: { flexShrink: 1 },
  card: { gap: spacing.md, backgroundColor: surface.raised, borderRadius: 12, borderWidth: 1, borderColor: surface.border, padding: spacing.md },
  field: { gap: spacing.xs },
  label: { color: text.primary, fontSize: fontSize.caption, fontWeight: '600' },
  input: { borderWidth: 1, borderColor: surface.borderStrong, borderRadius: 8, minHeight: controlSize.touchTarget,
    color: text.primary, fontSize: fontSize.body, paddingHorizontal: spacing.sm, paddingVertical: spacing.xs },
  multiline: { minHeight: 68, textAlignVertical: 'top' },
  select: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: spacing.sm },
  switchRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  button: { minHeight: controlSize.touchTarget, borderWidth: 1, borderColor: surface.borderStrong, borderRadius: 8,
    paddingHorizontal: spacing.sm, paddingVertical: spacing.xs, alignItems: 'center', justifyContent: 'center' },
  buttonText: { color: text.primary, fontSize: fontSize.caption, fontWeight: '700', textAlign: 'center' },
  primary: { backgroundColor: action.primary, borderColor: action.primary },
  primaryText: { color: action.primaryForeground },
  disabled: { backgroundColor: surface.sunken, borderColor: surface.border },
  divider: { gap: spacing.xs, paddingTop: spacing.sm, borderTopColor: surface.border, borderTopWidth: 1 },
  notice: { backgroundColor: statusPalette.ACTION_REQUIRED.surface, color: statusPalette.ACTION_REQUIRED.foreground, padding: spacing.sm, borderRadius: 8 },
  overlay: { flex: 1, backgroundColor: '#15243B99', alignItems: 'center', justifyContent: 'center', padding: spacing.md },
  modal: { width: '100%', maxWidth: 480, maxHeight: '90%', gap: spacing.sm, padding: spacing.md, backgroundColor: surface.raised, borderRadius: 14 },
  choices: { flexGrow: 0, flexShrink: 1 },
  choice: { minHeight: controlSize.touchTarget, paddingVertical: spacing.sm, justifyContent: 'center', borderBottomColor: surface.border, borderBottomWidth: 1 },
  preview: { height: 320, width: '100%' },
});
