import {
  permitsProgression,
  readScreeningResult,
} from '@dawatrace/shared/clinical/index.js';
import type { ScreeningResult } from '@dawatrace/shared/clinical/index.js';
import {
  actionIdempotencyKey,
  DispensingWorkflow,
  DurableActionJournal,
  PosDispensingClient,
} from '@dawatrace/shared/dispensing/index.js';
import type {
  CounsellingRecordRequest,
  DispensingEpisodeDTO,
  GateState,
  PaymentTenderType,
  PaymentProcessRequest,
  CollectionConfirmRequest,
  JournalAction,
} from '@dawatrace/shared/dispensing/index.js';
import {
  action,
  controlSize,
  fontSize,
  spacing,
  statusPalette,
  surface,
  text,
} from '@dawatrace/shared/design-system/index.js';
import { formatMoney } from '@dawatrace/shared/money.js';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  SafeAreaView,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';

import type { AndroidClinicalSummary } from './components/tibatrace/ClinicalSummaryCard';
import { readableColumn } from './components/tibatrace/layout';
import { OperationalStatusStrip } from './components/tibatrace/OperationalStatusStrip';
import { TibaTraceBrand } from './components/tibatrace/TibaTraceBrand';
import { createAndroidPosRuntime } from './native/runtime';
import { SecureOfflineStore } from './offline/secureStore';
import { CollectionScreen, CounsellingScreen } from './screens/CounsellingScreen';
import { ClinicalReviewScreen } from './screens/ClinicalReviewScreen';
import { DispensingScreen } from './screens/DispensingScreen';
import { useSingleSubmission } from './components/tibatrace/useSingleSubmission';
import { PrescriptionIntakeScreen } from './screens/PrescriptionIntakeScreen';
import { PaymentScreen } from './screens/PaymentScreen';
import { PrintCentreScreen } from './screens/PrintCentreScreen';
import { RegisterCentreScreen } from './screens/RegisterCentreScreen';
import { RetailScreen } from './screens/RetailScreen';
import { SyncCentreScreen } from './screens/SyncCentreScreen';
import { ActivationScreen } from './screens/ActivationScreen';

type WorkspaceScreen = 'intake' | 'queue' | 'episode' | 'clinical-review' | 'payment' | 'counselling' | 'collection' | 'retail' | 'register' | 'print' | 'sync';

interface ClinicalScreeningOutcome {
  readonly summary: AndroidClinicalSummary;
  readonly result: ScreeningResult;
}

const runtime = createAndroidPosRuntime();
const EMPTY_GATE: GateState = {
  canTakePayment: false,
  canConfirmCollection: false,
  blockedReason: 'No dispensing episode loaded.',
  outcomeUnknown: false,
};
const UNSCREENED: AndroidClinicalSummary = {
  safeToProceed: false,
  screened: false,
  stale: false,
  blockingCount: 0,
  connectivity: 'ONLINE',
  headlineTitle: 'Clinical screening required',
  headlineDetail: 'Medicine cannot progress until an authoritative screening completes.',
  headlineStatus: 'PROCESSING',
};

export default function App() {
  const [authenticated, setAuthenticated] = useState(false);
  const [restoring, setRestoring] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    void (async () => {
      try {
        if (!(await runtime.secureStore.isAvailable())) {
          throw new Error('Android Keystore is unavailable. This device cannot run TibaTrace POS.');
        }
        const restored = await runtime.session.restore();
        if (restored) {
          const response = await runtime.session.fetch('/api/identity/me/');
          if (!response.ok) throw new Error('The saved operator session is no longer valid.');
          setAuthenticated(true);
        }
      } catch (cause) {
        await runtime.session.logout().catch(() => undefined);
        setError(cause instanceof Error ? cause.message : String(cause));
      } finally {
        setRestoring(false);
      }
    })();
  }, []);

  if (restoring) {
    return <LoadingScreen message="Restoring secure operator session…" />;
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" backgroundColor={surface.page} />
      {authenticated ? (
        <ActivationScreen runtime={runtime} onLogout={async () => {
          await runtime.session.logout();
          setAuthenticated(false);
        }}>
          <PosWorkspace onLogout={async () => {
            await runtime.session.logout();
            setAuthenticated(false);
          }} />
        </ActivationScreen>
      ) : (
        <LoginScreen
          initialError={error}
          onLogin={async (username, password, otpCode) => {
            await runtime.session.login(username, password, otpCode);
            setError('');
            setAuthenticated(true);
          }}
        />
      )}
    </SafeAreaView>
  );
}

function PosWorkspace({ onLogout }: { readonly onLogout: () => Promise<void> }) {
  const client = useMemo(
    () =>
      new PosDispensingClient(
        `${runtime.apiBaseUrl}/api/pos/dispensing`,
        '',
        15000,
        { fetcher: runtime.session.fetch.bind(runtime.session) },
      ),
    [],
  );
  const workflow = useMemo(() => new DispensingWorkflow(client), [client]);
  const [queue, setQueue] = useState<readonly DispensingEpisodeDTO[]>([]);
  const [episode, setEpisode] = useState<DispensingEpisodeDTO | null>(null);
  const [gate, setGate] = useState<GateState>(EMPTY_GATE);
  const [clinical, setClinical] = useState<AndroidClinicalSummary>(UNSCREENED);
  const [clinicalResult, setClinicalResult] = useState<ScreeningResult | null>(null);
  const [screen, setScreen] = useState<WorkspaceScreen>('queue');
  const [intakeVisited, setIntakeVisited] = useState(false);
  const apiFetch = useMemo(() => runtime.session.fetch.bind(runtime.session), []);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [deviceId, setDeviceId] = useState('');
  const [journal, setJournal] = useState<DurableActionJournal | null>(null);
  const [journalReady, setJournalReady] = useState(false);
  const [journalBlocked, setJournalBlocked] = useState(false);
  const [locked, setLocked] = useState(false);

  const syncWorkflow = useCallback(() => {
    setEpisode(workflow.current);
    setGate(workflow.gate());
  }, [workflow]);

  const loadQueue = useCallback(async () => {
    setBusy(true);
    try {
      setQueue(await client.getQueue());
      setNotice('');
    } catch (cause) {
      setNotice(describe(cause));
    } finally {
      setBusy(false);
    }
  }, [client]);

  useEffect(() => {
    void runtime
      .deviceId()
      .then(async (resolvedDeviceId) => {
        setDeviceId(resolvedDeviceId);
        const tenantId = runtime.session.current?.tenantId;
        if (!tenantId) throw new Error('The operator session has no tenant.');
        const next = new DurableActionJournal(
          new SecureOfflineStore({
            keystore: runtime.secureStore,
            tenantId,
            deviceId: resolvedDeviceId,
          }),
        );
        await next.initialise();
        setJournal(next);
        setJournalReady(true);
        if (workflow.current) {
          setJournalBlocked(!next.canProceed(workflow.current.id));
        }
      })
      .catch((cause: unknown) => setNotice(describe(cause)));
    void loadQueue();
  }, [loadQueue]);

  const selectEpisode = useCallback(
    async (id: string) => {
      setBusy(true);
      setClinical(UNSCREENED);
      setClinicalResult(null);
      try {
        const loaded = await workflow.load(id);
        syncWorkflow();
        setJournalBlocked(journal ? !journal.canProceed(loaded.id) : false);
        setScreen('episode');
        setNotice('');
        if (!loaded.lines.length && !loaded.authorized_items?.some(item => item.sku_id)) return;
        const outcome = await screenClinically(loaded, deviceId || (await runtime.deviceId()));
        setClinical(outcome.summary);
        setClinicalResult(outcome.result);
      } catch (cause) {
        setClinical({
          ...UNSCREENED,
          headlineTitle: 'Clinical screening unavailable',
          headlineDetail: 'Supply is blocked until the screening service can be reached.',
          headlineStatus: 'BLOCKING',
        });
        setClinicalResult(null);
        setNotice(describe(cause));
      } finally {
        syncWorkflow();
        setBusy(false);
      }
    },
    [deviceId, journal, syncWorkflow, workflow],
  );

  const runAction = useCallback(
    async (action: () => Promise<{ readonly kind: string; readonly message?: string }>) => {
      setBusy(true);
      try {
        const outcome = await action();
        if (outcome.kind !== 'ok') setNotice(outcome.message ?? 'The action was not completed.');
        else setNotice('');
      } catch (cause) {
        setNotice(describe(cause));
      } finally {
        syncWorkflow();
        setBusy(false);
      }
    },
    [syncWorkflow],
  );

  const attempt = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;
  const effectiveGate: GateState =
    !journalReady || journalBlocked
      ? {
          canTakePayment: false,
          canConfirmCollection: false,
          blockedReason: !journalReady
            ? 'Secure action recovery is still starting.'
            : 'A previous payment or collection has an unknown outcome. Reconcile it before continuing.',
          outcomeUnknown: journalBlocked,
        }
      : gate;

  const runJournalled = (
    input: JournalAction,
    action: () => Promise<{
      readonly kind: 'ok' | 'blocked' | 'unknown';
      readonly message?: string;
    }>,
  ) =>
    runAction(async () => {
      if (!journal) throw new Error('Secure action recovery is not ready.');
      try {
        return await journal.run(input, action);
      } finally {
        setJournalBlocked(!journal.canProceed(input.episodeId));
      }
    });

  const pending = episode ? journal?.entries.find(entry =>
    entry.episodeId === episode.id && entry.state === 'PENDING' && (entry.type === 'PAYMENT' || entry.type === 'COLLECTION'),
  ) : undefined;
  const pendingPayment = pending?.type === 'PAYMENT';
  const pendingOwner = pending?.payload['operator_id'];
  const pendingInWorkspace = Boolean(pending && ['episode', 'payment', 'collection'].includes(screen));
  const canResume = Boolean(!busy && pending &&
    (!pendingOwner || pendingOwner === runtime.session.current?.userId) &&
    (pendingPayment ? effectiveGate.canTakePayment : effectiveGate.canConfirmCollection));

  async function resumeOriginal() {
    if (!pending || !canResume) return;
    const { operator_id: _operator, ...request } = pending.payload;
    await runJournalled(pending, () => pendingPayment
      ? workflow.takePayment(request as unknown as PaymentProcessRequest)
      : workflow.confirmCollection(request as unknown as CollectionConfirmRequest));
  }

  return (
    <View style={styles.workspace}>
      <View style={styles.topBar}>
        <View style={styles.topBarRow}>
          <TibaTraceBrand />
          <View style={styles.operatorActions}>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => setLocked(true)} style={styles.secondary}><Text style={styles.secondaryLabel}>Lock</Text></Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void onLogout()} style={styles.secondary}><Text style={styles.secondaryLabel}>Sign out</Text></Pressable>
          </View>
        </View>
        <View style={styles.workspaces} accessibilityLabel="POS workspaces">
          {([{ id: 'queue', label: 'Clinical' }, { id: 'retail', label: 'Retail' }, { id: 'register', label: 'Register' },
            { id: 'print', label: 'Print' }, { id: 'sync', label: 'Sync' }] as const).map(({ id, label }) => {
            const selected = screen === id || (id === 'queue' && !['retail', 'register', 'print', 'sync'].includes(screen));
            return <Pressable key={id} accessibilityRole="button" accessibilityState={{ selected, disabled: busy }} disabled={busy} onPress={() => setScreen(id)}
              style={[styles.workspaceButton, selected && styles.workspaceButtonSelected]}>
              <Text style={[styles.workspaceLabel, selected && styles.workspaceLabelSelected]}>{label}</Text>
            </Pressable>;
          })}
        </View>
      </View>
      <OperationalStatusStrip
        apiBaseUrl={runtime.apiBaseUrl}
        apiFetch={apiFetch}
        deviceId={deviceId}
      />
      {notice ? (
        <View accessibilityLiveRegion="assertive" style={styles.notice}>
          <Text style={styles.noticeText}>{notice}</Text>
        </View>
      ) : null}
      {busy ? <ActivityIndicator style={styles.progress} color={action.primary} /> : null}

      <View style={styles.screenArea}>
        {screen === 'queue' ? (
          <QueueScreen queue={queue} busy={busy} intakeReady={Boolean(deviceId)} onRefresh={loadQueue} onSelect={selectEpisode}
            onOpenIntake={() => { setIntakeVisited(true); setNotice(''); setScreen('intake'); }} />
        ) : null}
        {intakeVisited ? (
          <View style={screen === 'intake' ? styles.screenArea : { display: 'none' }}>
            <PrescriptionIntakeScreen apiFetch={apiFetch} deviceId={deviceId} onBack={() => setScreen('queue')} onEpisodeOpened={selectEpisode} />
          </View>
        ) : null}
        {pendingInWorkspace && pending ? (
          <View style={styles.recovery}>
            <Text accessibilityRole="header" style={styles.title}>Resume original {pendingPayment ? 'payment' : 'collection'}</Text>
            <Text style={styles.muted}>{pendingPayment
              ? `${pending.payload['tender_type']} · ${formatMoney(String(pending.payload['paid_amount']))}`
              : `Collector · ${pending.payload['collector_name']}`}</Text>
            <Text style={styles.muted}>{pendingOwner && pendingOwner !== runtime.session.current?.userId
              ? 'The operator who recorded this action must sign in to resume it.'
              : 'Confirm these details before resending the saved action with its original reference.'}</Text>
            <Pressable accessibilityRole="button" accessibilityState={{ disabled: !canResume }} disabled={!canResume}
              onPress={() => void resumeOriginal()} style={[styles.primary, !canResume && styles.primaryDisabled]}>
              <Text style={[styles.primaryLabel, !canResume && styles.primaryLabelDisabled]}>{busy ? 'Resuming…' : 'Retry saved action'}</Text>
            </Pressable>
          </View>
        ) : null}
        {screen === 'episode' && !pendingInWorkspace ? (
          <DispensingScreen
            key={episode?.id ?? 'unselected'}
            episode={episode}
            clinical={clinical}
            gateBlockedReason={effectiveGate.blockedReason}
            canConfirmCollection={effectiveGate.canConfirmCollection}
            canTakePayment={effectiveGate.canTakePayment}
            onOpenPayment={() => setScreen('payment')}
            onConfirmCollection={() => setScreen('collection')}
            onReviewFinding={() => setScreen('clinical-review')}
            apiFetch={apiFetch}
            onTransition={() => {
              if (episode) void selectEpisode(episode.id);
            }}
          />
        ) : null}
        {screen === 'clinical-review' && episode && clinicalResult ? (
          <ClinicalReviewScreen
            episode={episode}
            result={clinicalResult}
            busy={busy}
            onBack={() => setScreen('episode')}
            onRequestReview={async () => {
              const response = await runtime.session.fetch(
                `/api/pos/clinical-screening/${clinicalResult.screeningId}/request-pharmacist/`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                  body: JSON.stringify({
                    cashier_id: runtime.session.current?.userId ?? '',
                    expected_context_hash: clinicalResult.contextHash,
                  }),
                },
              );
              if (!response.ok) throw new Error(`The pharmacist review request was refused (${response.status}).`);
              setNotice('Pharmacist review request recorded.');
            }}
            onSubmit={async (input) => {
              const response = await runtime.session.fetch(
                `/api/pos/clinical-screening/${clinicalResult.screeningId}/pharmacist-review/`,
                {
                  method: 'POST',
                  headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                  body: JSON.stringify({
                    finding_id: input.findingId,
                    decision: input.decision,
                    clinical_justification: input.clinicalJustification,
                    conditions: input.conditions,
                    follow_up_actions: input.followUpActions,
                    idempotency_key: `POS-ANDROID-CLINICAL-${Date.now()}-${Math.random().toString(16).slice(2)}`,
                    expected_context_hash: clinicalResult.contextHash,
                  }),
                },
              );
              if (!response.ok) throw new Error(`The clinical decision was refused (${response.status}).`);
              const result = readScreeningResult(await response.json());
              setClinicalResult(result);
              setClinical(toAndroidClinicalSummary(result));
              setNotice('Clinical decision recorded.');
              setScreen('episode');
            }}
            onOverrideAction={async (input) => {
              const idempotencyKey = `POS-ANDROID-OVERRIDE-${Date.now()}-${Math.random().toString(16).slice(2)}`;
              let path = '/api/pos/clinical-screening/overrides/';
              let body: Record<string, string> = {};

              if (input.action === 'request') {
                body = {
                  screening_id: clinicalResult.screeningId,
                  finding_id: input.findingId,
                  override_reason: input.overrideReason ?? 'CLINICALLY_JUSTIFIED',
                  requested_reason: input.requestedReason ?? '',
                  supporting_notes: input.supportingNotes ?? '',
                  idempotency_key: idempotencyKey,
                  expected_context_hash: clinicalResult.contextHash,
                };
              } else {
                if (!input.overrideId) throw new Error('The override record is missing. Refresh the clinical result and try again.');
                path = `/api/pos/clinical-screening/overrides/${input.overrideId}/${input.action}/`;
                if (input.action === 'start-review') {
                  body = {};
                } else if (input.action === 'approve') {
                  body = {
                    clinical_justification: input.clinicalJustification ?? '',
                    conditions: input.conditions ?? '',
                    ...(input.expiresAt ? { expires_at: input.expiresAt } : {}),
                    idempotency_key: idempotencyKey,
                    expected_context_hash: clinicalResult.contextHash,
                  };
                } else if (input.action === 'reject') {
                  body = { rejection_reason: input.reason ?? '' };
                } else {
                  body = { revocation_reason: input.reason ?? '' };
                }
              }

              const response = await runtime.session.fetch(path, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
                body: JSON.stringify(body),
              });
              if (!response.ok) throw new Error(`The override action was refused (${response.status}).`);
              const refreshed = await runtime.session.fetch(
                `/api/pos/clinical-screening/${clinicalResult.screeningId}/`,
                { headers: { Accept: 'application/json' } },
              );
              if (!refreshed.ok) throw new Error(`The clinical result could not be refreshed (${refreshed.status}).`);
              const result = readScreeningResult(await refreshed.json());
              setClinicalResult(result);
              setClinical(toAndroidClinicalSummary(result));
              setNotice('Clinical override lifecycle updated.');
            }}
          />
        ) : null}
        {screen === 'payment' && episode && !pendingInWorkspace ? (
          <PaymentScreen
          key={`${episode.id}-${episode.payment_state}`}
          paymentState={episode.payment_state}
          amountDue={episode.amount_due}
          amountSettled={episode.amount_settled}
          canTakePayment={effectiveGate.canTakePayment}
          blockedReason={effectiveGate.canTakePayment ? '' : effectiveGate.blockedReason}
          busy={busy}
          clinical={clinical}
          onTakePayment={(tender: PaymentTenderType, amount: string, reference: string) => {
            const idempotencyKey = actionIdempotencyKey(
              episode.id,
              'payment',
              attempt(),
            );
            const request = {
                tender_type: tender,
                paid_amount: amount,
                payment_reference: reference,
                device_id: deviceId,
                idempotency_key: idempotencyKey,
              };
            return runJournalled(
              {
                id: attempt(),
                type: 'PAYMENT',
                episodeId: episode.id,
                idempotencyKey,
                payload: { ...request, operator_id: runtime.session.current?.userId },
              },
              () => workflow.takePayment(request),
            );
          }}
          />
        ) : null}
        {screen === 'counselling' && episode ? (
          <CounsellingScreen
          key={`${episode.id}-${episode.counselling_status}`}
          counsellingStatus={episode.counselling_status}
          busy={busy}
          onRecord={(request: CounsellingRecordRequest) =>
            void runAction(() => workflow.recordCounselling(request))
          }
          />
        ) : null}
        {screen === 'collection' && episode && !pendingInWorkspace ? (
          <CollectionScreen
          key={`${episode.id}-${episode.collected_at ?? ''}`}
          canConfirm={effectiveGate.canConfirmCollection}
          blockedReason={
            effectiveGate.canConfirmCollection ? '' : effectiveGate.blockedReason
          }
          collectedAt={episode.collected_at ?? null}
          collectorName={episode.collector_name}
          busy={busy}
          onConfirm={(name, idNumber, relationship) => {
            const idempotencyKey = actionIdempotencyKey(
              episode.id,
              'collection',
              attempt(),
            );
            const request = {
                collector_name: name,
                collector_id_number: idNumber,
                collector_relationship: relationship,
                idempotency_key: idempotencyKey,
              };
            return runJournalled(
              {
                id: attempt(),
                type: 'COLLECTION',
                episodeId: episode.id,
                idempotencyKey,
                payload: { ...request, operator_id: runtime.session.current?.userId },
              },
              () => workflow.confirmCollection(request),
            );
          }}
          />
        ) : null}
        {screen === 'retail' ? (
          <RetailScreen
            apiBaseUrl={runtime.apiBaseUrl}
            apiFetch={apiFetch}
            deviceId={deviceId}
          />
        ) : null}
        {screen === 'register' ? (
          <RegisterCentreScreen
            apiBaseUrl={runtime.apiBaseUrl}
            apiFetch={apiFetch}
            deviceId={deviceId}
          />
        ) : null}
        {screen === 'print' ? (
          <PrintCentreScreen
            apiFetch={apiFetch}
            apiBaseUrl={runtime.apiBaseUrl}
            deviceId={deviceId}
          />
        ) : null}
        {screen === 'sync' ? (
          <SyncCentreScreen
            apiFetch={apiFetch}
            deviceId={deviceId}
            journal={journal}
            onOpenPrint={() => setScreen('print')}
            onReconciled={async () => {
              if (!workflow.current) return;
              const current = await workflow.refresh();
              syncWorkflow();
              setJournalBlocked(current ? !(journal?.canProceed(current.id) ?? true) : false);
            }}
          />
        ) : null}
      </View>

      {episode && ['episode', 'clinical-review', 'payment', 'counselling', 'collection'].includes(screen) ? (
        <View style={[styles.navigationBar, styles.navigation]} accessibilityLabel="Dispensing steps">
          <NavButton label="Episode" disabled={busy} onPress={() => setScreen('episode')} />
          <NavButton label="Clinical" disabled={busy || !clinicalResult} onPress={() => setScreen('clinical-review')} />
          <NavButton
            label="Payment"
            disabled={
              busy || (!effectiveGate.canTakePayment && !['PARTIALLY_PAID', 'PAID'].includes(episode.payment_state))
            }
            onPress={() => setScreen('payment')}
          />
          <NavButton label="Counselling" disabled={busy} onPress={() => setScreen('counselling')} />
          <NavButton label="Collection" disabled={busy} onPress={() => setScreen('collection')} />
        </View>
      ) : null}
      <WorkstationLockModal
        visible={locked}
        onUnlock={async (username, password, otpCode) => {
          if (!(await runtime.verify(username, password, otpCode))) {
            throw new Error('Those credentials do not match the operator who locked this device.');
          }
          setLocked(false);
        }}
        onSignOut={onLogout}
      />
    </View>
  );
}

function WorkstationLockModal({
  visible,
  onUnlock,
  onSignOut,
}: {
  readonly visible: boolean;
  readonly onUnlock: (username: string, password: string, otpCode?: string) => Promise<void>;
  readonly onSignOut: () => Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return (
    <Modal visible={visible} animationType="fade" onRequestClose={() => undefined}>
      <SafeAreaView style={styles.lockScreen}>
        <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.lockScroll}>
          <View accessibilityViewIsModal style={styles.lockCard}>
            <TibaTraceBrand />
            <Text style={styles.title}>Device locked</Text>
            <Text style={styles.muted}>Re-verify the current operator. Register and shift accountability remain unchanged.</Text>
            {error ? <View accessibilityLiveRegion="assertive" style={styles.notice}><Text style={styles.noticeText}>{error}</Text></View> : null}
            <Text style={styles.label}>Username</Text>
            <TextInput autoCapitalize="none" autoComplete="username" value={username} onChangeText={setUsername} style={styles.input} />
            <Text style={styles.label}>Password</Text>
            <TextInput autoComplete="password" secureTextEntry value={password} onChangeText={setPassword} style={styles.input} />
            <Text style={styles.label}>Authenticator / recovery code (if enabled)</Text>
            <TextInput accessibilityLabel="Authenticator or recovery code" autoCapitalize="none" autoCorrect={false} value={otpCode} onChangeText={setOtpCode} maxLength={80} style={styles.input} />
            <Pressable
              accessibilityRole="button"
              disabled={busy || !username.trim() || !password}
              onPress={() => {
                setBusy(true);
                setError('');
                void onUnlock(username.trim(), password, otpCode)
                  .catch((cause: unknown) => setError(describe(cause)))
                  .finally(() => {
                    setBusy(false);
                    setPassword('');
                    setOtpCode('');
                  });
              }}
              style={[styles.primary, (busy || !username.trim() || !password) && styles.primaryDisabled]}
            >
              <Text style={[styles.primaryLabel, (busy || !username.trim() || !password) && styles.primaryLabelDisabled]}>{busy ? 'Verifying…' : 'Unlock device'}</Text>
            </Pressable>
            <Pressable accessibilityRole="button" disabled={busy} onPress={() => void onSignOut()} style={styles.secondary}>
              <Text style={styles.secondaryLabel}>Sign out instead</Text>
            </Pressable>
          </View>
        </ScrollView>
      </SafeAreaView>
    </Modal>
  );
}

function QueueScreen({
  queue,
  busy,
  onRefresh,
  onSelect,
  intakeReady,
  onOpenIntake,
}: {
  readonly queue: readonly DispensingEpisodeDTO[];
  readonly busy: boolean;
  readonly onRefresh: () => Promise<void>;
  readonly onSelect: (id: string) => Promise<void>;
  readonly intakeReady: boolean;
  readonly onOpenIntake: () => void;
}) {
  return (
    <ScrollView style={styles.screenArea} contentContainerStyle={[styles.queue, readableColumn]}>
      <View style={styles.queueHeader}>
        <View>
          <Text style={styles.title}>Dispensing queue</Text>
          <Text style={styles.muted}>{queue.length} prescriptions waiting</Text>
        </View>
        <Pressable disabled={busy} onPress={() => void onRefresh()} style={styles.secondary}>
          <Text style={styles.secondaryLabel}>Refresh</Text>
        </Pressable>
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ disabled: !intakeReady }} disabled={!intakeReady}
        onPress={onOpenIntake} style={[styles.primary, !intakeReady && styles.primaryDisabled]}>
        <Text style={[styles.primaryLabel, !intakeReady && styles.primaryLabelDisabled]}>Prescription intake</Text>
      </Pressable>
      {queue.map((item) => (
        <Pressable
          key={item.id}
          accessibilityRole="button"
          disabled={busy}
          onPress={() => void onSelect(item.id)}
          style={styles.queueItem}
        >
          <View>
            <Text style={styles.queueNumber}>{item.patient_name ?? 'Name not recorded'}</Text>
            {/* Patient leads. The dispensing number alone cannot prevent a wrong
                episode pick from a crowded queue. */}
            <Text style={styles.muted}>
              {item.patient_number ? `${item.patient_number} · ` : ''}
              {item.dispensing_number}
            </Text>
          </View>
          <Text style={styles.queueStatus}>{item.status.replace(/_/g, ' ')}</Text>
        </Pressable>
      ))}
      {!busy && queue.length === 0 ? (
        <Text style={styles.emptyText}>No prescriptions are currently waiting.</Text>
      ) : null}
    </ScrollView>
  );
}

function NavButton({
  label,
  disabled = false,
  onPress,
}: {
  readonly label: string;
  readonly disabled?: boolean;
  readonly onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityState={{ disabled }}
      disabled={disabled}
      onPress={onPress}
      style={styles.navButton}
    >
      <Text style={[styles.navLabel, disabled && styles.navDisabled]}>{label}</Text>
    </Pressable>
  );
}

function LoginScreen({
  initialError,
  onLogin,
}: {
  readonly initialError: string;
  readonly onLogin: (username: string, password: string, otpCode?: string) => Promise<void>;
}) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [showCode, setShowCode] = useState(false);
  const [error, setError] = useState(initialError);
  const passwordInput = useRef<TextInput>(null);
  const codeInput = useRef<TextInput>(null);
  const { submit, submitting } = useSingleSubmission();
  const enabled = !submitting && Boolean(username.trim() && password && (!showCode || otpCode.trim()));

  function signIn() {
    if (!enabled) return;
    void submit(async () => {
      setError('');
      try {
        await onLogin(username.trim(), password, otpCode.trim() || undefined);
      } catch (cause) {
        const message = describe(cause);
        setError(message);
        if (/authenticator|recovery code|verification code|otp/i.test(message)) {
          setShowCode(true);
        } else {
          setPassword('');
        }
        setOtpCode('');
      }
    });
  }

  return (
    <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.login}>
      <View style={styles.loginCard}>
        <TibaTraceBrand />
        <View style={styles.loginHeading}>
          <Text accessibilityRole="header" style={styles.title}>Sign in to POS</Text>
          <Text style={styles.muted}>Use your TibaTrace operator account.</Text>
        </View>
        {error ? (
          <View accessibilityLiveRegion="assertive" style={styles.loginNotice}>
            <Text style={styles.noticeText}>{error}</Text>
          </View>
        ) : null}
        <View style={styles.loginField}>
          <Text style={styles.label}>Email or username</Text>
          <TextInput accessibilityLabel="Email or username" autoCapitalize="none" autoCorrect={false}
            autoComplete="username" returnKeyType="next" editable={!submitting} value={username}
            onChangeText={setUsername} onSubmitEditing={() => passwordInput.current?.focus()} style={styles.input} />
        </View>
        <View style={styles.loginField}>
          <Text style={styles.label}>Password</Text>
          <TextInput ref={passwordInput} accessibilityLabel="Password" autoCapitalize="none" autoCorrect={false}
            autoComplete="current-password" returnKeyType={showCode ? 'next' : 'go'} secureTextEntry
            editable={!submitting} value={password} onChangeText={setPassword} style={styles.input}
            onSubmitEditing={() => { if (showCode) codeInput.current?.focus(); else signIn(); }} />
        </View>
        {showCode ? <View style={styles.loginField}>
          <Text style={styles.label}>Authenticator or recovery code</Text>
          <TextInput ref={codeInput} accessibilityLabel="Authenticator or recovery code" autoCapitalize="none"
            autoCorrect={false} value={otpCode} editable={!submitting} onChangeText={setOtpCode}
            returnKeyType="go" onSubmitEditing={signIn} maxLength={80} style={styles.input} />
        </View> : null}
        <Pressable accessibilityRole="button" accessibilityState={{ disabled: !enabled, busy: submitting }}
          disabled={!enabled} onPress={signIn} style={[styles.primary, !enabled && styles.primaryDisabled]}>
          <Text style={[styles.primaryLabel, !enabled && styles.primaryLabelDisabled]}>{submitting ? 'Signing in…' : 'Sign in'}</Text>
        </Pressable>
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showCode }} disabled={submitting}
          onPress={() => { setShowCode(!showCode); setOtpCode(''); }} style={styles.loginCode}>
          <Text style={styles.loginCodeLabel}>{showCode ? 'Hide verification code' : 'Use a verification code'}</Text>
        </Pressable>
      </View>
      <Text style={styles.version}>Version {runtime.version}</Text>
    </ScrollView>
  );
}

function LoadingScreen({ message }: { readonly message: string }) {
  return (
    <SafeAreaView style={styles.loading}>
      <TibaTraceBrand />
      <ActivityIndicator color={action.primary} />
      <Text style={styles.muted}>{message}</Text>
    </SafeAreaView>
  );
}

async function screenClinically(
  episode: DispensingEpisodeDTO,
  deviceId: string,
): Promise<ClinicalScreeningOutcome> {
  const response = await runtime.session.fetch('/api/pos/clinical-screening/evaluate/', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    body: JSON.stringify({
      transaction_id: `POS-ANDROID-${episode.dispensing_number}`,
      device_id: deviceId,
      patient_id: episode.patient,
      prescription_id: episode.prescription,
      dispensing_episode_id: episode.id,
      basket_lines: episode.lines.length ? episode.lines.map((line) => ({
        line_id: line.id,
        sku_id: line.supplied_sku || line.prescribed_sku,
        quantity: Number(line.quantity_authorized),
        dose_instructions: line.dosage_label_instructions,
      })) : (episode.authorized_items ?? []).filter(item => item.sku_id).map(item => ({
        sku_id: item.sku_id,
        quantity: Number(item.quantity_remaining),
        prescription_item_id: item.id,
      })),
    }),
  });
  if (!response.ok) throw new Error(`Clinical screening responded ${response.status}.`);
  const result = readScreeningResult(await response.json());
  return { summary: toAndroidClinicalSummary(result), result };
}

function toAndroidClinicalSummary(result: ScreeningResult): AndroidClinicalSummary {
  const safe = permitsProgression(result);
  return {
    safeToProceed: safe,
    screened: true,
    stale: false,
    blockingCount: result.blockingCount,
    connectivity: 'ONLINE',
    headlineTitle: safe
      ? 'Safe to proceed'
      : result.blockingCount > 0
        ? `${result.blockingCount} blocking finding${result.blockingCount === 1 ? '' : 's'}`
        : 'Clinical review required',
    headlineDetail: safe
      ? 'Clinical screening is current with no unresolved blocking findings.'
      : 'Review and resolve the clinical result before continuing.',
    headlineStatus: safe ? 'SAFE' : result.blockingCount > 0 ? 'BLOCKING' : 'PHARMACIST_REVIEW',
  };
}

function describe(cause: unknown): string {
  return cause instanceof Error ? cause.message : String(cause);
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: surface.page },
  workspace: { flex: 1, backgroundColor: surface.page },
  screenArea: { flex: 1 },
  recovery: { padding: spacing.lg, gap: spacing.md },
  topBar: {
    minHeight: 64,
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.sm,
    gap: spacing.xs,
    borderBottomWidth: 1,
    borderBottomColor: surface.border,
    backgroundColor: surface.raised,
  },
  topBarRow: { flexDirection: 'row', flexWrap: 'wrap', alignItems: 'center', justifyContent: 'space-between', gap: spacing.xs },
  operatorActions: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  workspaces: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs },
  workspaceButton: { flexGrow: 1, minHeight: controlSize.touchTarget, paddingHorizontal: spacing.sm,
    paddingVertical: spacing.xs, alignItems: 'center', justifyContent: 'center', borderRadius: 8 },
  workspaceButtonSelected: { backgroundColor: statusPalette.SAFE.surface },
  workspaceLabel: { fontWeight: '600', fontSize: fontSize.caption, color: text.secondary, textAlign: 'center' },
  workspaceLabelSelected: { color: statusPalette.SAFE.foreground, fontWeight: '700' },
  progress: { position: 'absolute', zIndex: 10, top: 70, right: spacing.lg },
  notice: {
    margin: spacing.md,
    padding: spacing.md,
    borderRadius: 8,
    borderLeftWidth: 4,
    borderLeftColor: statusPalette.BLOCKING.accent,
    backgroundColor: statusPalette.BLOCKING.surface,
  },
  noticeText: { color: statusPalette.BLOCKING.foreground, fontSize: fontSize.body },
  queue: { padding: spacing.lg, gap: spacing.md, paddingBottom: spacing.xxxl },
  queueHeader: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  title: { fontSize: fontSize.screenTitle, fontWeight: '700', color: text.primary },
  muted: { color: text.secondary, fontSize: fontSize.body },
  queueItem: {
    minHeight: 72,
    padding: spacing.md,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: surface.border,
    backgroundColor: surface.raised,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  queueNumber: { fontSize: fontSize.bodyLarge, fontWeight: '700', color: text.primary },
  queueStatus: { fontSize: fontSize.caption, color: text.secondary },
  emptyText: { paddingVertical: spacing.xxl, textAlign: 'center', color: text.secondary },
  navigationBar: {
    minHeight: 58,
    borderTopWidth: 1,
    borderTopColor: surface.border,
    backgroundColor: surface.raised,
  },
  navigation: { flexDirection: 'row', flexWrap: 'wrap', flexShrink: 0 },
  navButton: { flexGrow: 1, minWidth: 66, minHeight: 54, alignItems: 'center', justifyContent: 'center', padding: spacing.xs },
  navLabel: { color: action.primary, fontSize: fontSize.caption, fontWeight: '600' },
  navDisabled: { color: text.tertiary },
  login: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: spacing.xl,
    gap: spacing.xl,
    backgroundColor: surface.page,
  },
  loginCard: {
    width: '100%', maxWidth: 440, alignSelf: 'center', gap: spacing.md, padding: spacing.lg,
    borderWidth: 1, borderColor: surface.border, borderRadius: 16, backgroundColor: surface.raised,
  },
  loginHeading: { gap: spacing.xs, marginVertical: spacing.xs },
  loginField: { gap: spacing.xs },
  loginNotice: { padding: spacing.sm, borderRadius: 8, backgroundColor: statusPalette.BLOCKING.surface },
  loginCode: { minHeight: controlSize.touchTarget, alignItems: 'center', justifyContent: 'center' },
  loginCodeLabel: { color: action.primary, fontSize: fontSize.body, fontWeight: '600' },
  label: { color: text.secondary, fontSize: fontSize.caption, textTransform: 'uppercase' },
  input: {
    minHeight: 48,
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    borderRadius: 10,
    backgroundColor: surface.raised,
    color: text.primary,
    fontSize: fontSize.bodyLarge,
  },
  primary: {
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 10,
    backgroundColor: action.primary,
    marginTop: spacing.md,
  },
  primaryDisabled: { backgroundColor: surface.sunken },
  primaryLabel: { color: action.primaryForeground, fontSize: fontSize.bodyLarge, fontWeight: '700' },
  primaryLabelDisabled: { color: text.secondary },
  secondary: {
    minHeight: 40,
    justifyContent: 'center',
    paddingHorizontal: spacing.md,
    borderWidth: 1,
    borderColor: surface.borderStrong,
    borderRadius: 8,
  },
  secondaryLabel: { color: text.primary, fontSize: fontSize.caption, fontWeight: '600' },
  loading: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: spacing.md },
  version: { color: text.secondary, textAlign: 'center', fontSize: fontSize.caption },
  lockScreen: { flex: 1, backgroundColor: surface.inverse },
  lockScroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', padding: spacing.lg },
  lockCard: { width: '100%', maxWidth: 440, gap: spacing.md, padding: spacing.xl, borderRadius: 16, backgroundColor: surface.raised },
});
