export interface DashboardMetric {
  readonly queue?: string;
  readonly label: string;
  readonly value: number;
  readonly detail: string;
  readonly accent: string;
  /** HQ hash destination when this metric can be opened. */
  readonly href?: string;
}

let activeTenantContext = '';

export function setHQTenantContext(tenantId: string): void {
  activeTenantContext = tenantId.trim();
}

export function getHQTenantContext(): string {
  return activeTenantContext;
}

function tenantHeaders(tenantId = ''): Record<string, string> {
  const resolvedTenant = tenantId.trim() || activeTenantContext;
  return resolvedTenant ? { 'X-Tenant-ID': resolvedTenant } : {};
}

export interface PrescriptionIntakeOptions {
  patients: readonly { id: string; name: string; number: string }[];
  practitioners: readonly { id: string; name: string; number: string }[];
  organizations: readonly { id: string; name: string }[];
  branches: readonly { id: string; name: string; organization: string }[];
  skus: readonly { id: string; name: string; unit: string }[];
  stores: readonly { id: string; name: string; branch: string }[];
  verified_prescriptions: readonly { id: string; prescription_number: string; location: string }[];
  priced_orders: readonly { id: string; order_number: string; branch: string; total: string }[];
  search_limited: boolean;
}

export async function loadPrescriptionIntakeOptions(query = '', signal?: AbortSignal, tenantId = ''): Promise<PrescriptionIntakeOptions> {
  const response = await fetch(`/api/prescriptions/intake-options/?q=${encodeURIComponent(query)}`, {
    credentials: 'include', headers: { Accept: 'application/json', ...tenantHeaders(tenantId) }, ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new Error(apiErrorMessage(await response.json().catch(() => null)) ?? 'Prescription intake options could not be loaded.');
  return response.json() as Promise<PrescriptionIntakeOptions>;
}

export async function createClinicalWorkflowRecord(path: '/api/prescriptions/' | '/api/dispensing/episodes/', payload: Record<string, unknown>, csrfToken: string, tenantId = ''): Promise<{ id: string; prescription_number?: string; dispensing_number?: string }> {
  let response: Response;
  try { response = await fetch(path, { method: 'POST', credentials: 'include', headers: {
    Accept: 'application/json', 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken, ...tenantHeaders(tenantId),
  }, body: JSON.stringify(payload) }); } catch {
    throw new Error('Outcome unknown. Refresh the prescription/episode queue before retrying with the same original reference or episode key.');
  }
  if (!response.ok) throw new Error(apiErrorMessage(await response.json().catch(() => null)) ?? 'The governed clinical command was refused.');
  return response.json() as Promise<{ id: string; prescription_number?: string; dispensing_number?: string }>;
}

export interface AttentionItem {
  readonly key?: string;
  readonly workflow?: string;
  readonly label: string;
  readonly value: number;
  readonly detail: string;
  readonly tone: string;
  /** HQ hash destination when this signal can be opened. */
  readonly href?: string;
}

export interface DataSummaryItem {
  readonly label: string;
  readonly value: number;
  /** HQ hash destination when this record count can be opened. */
  readonly href?: string;
}

export interface NetworkItem {
  readonly active_location_count: number;
  readonly active_patient_count: number;
  readonly active_practitioner_count: number;
  readonly active_user_count: number;
  readonly country_code: string;
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: string;
  readonly time_zone: string;
}

export interface TenantWorkspace extends NetworkItem {
  readonly active_organization_count: number;
  readonly created_at: string;
  readonly metadata: Readonly<Record<string, unknown>>;
  readonly suspension_reason: string;
  readonly updated_at: string;
}

export interface HQOverview {
  /** Missing access metadata fails closed during rolling upgrades. */
  readonly allowed_views?: readonly string[];
  readonly is_platform_owner?: boolean;
  readonly show_pos_handoff?: boolean;
  readonly attention_items: readonly AttentionItem[];
  readonly data_summary: readonly DataSummaryItem[];
  readonly generated_at: string;
  readonly is_platform_overview: boolean;
  readonly metrics: readonly DashboardMetric[];
  readonly network_items: readonly NetworkItem[];
  readonly scope_description: string;
  readonly scope_label: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly user_name: string;
}

export interface HQPatient {
  readonly consent_status: string;
  readonly full_name: string;
  readonly id: string;
  readonly is_active: boolean;
  readonly patient_number: string;
  readonly updated_at: string;
  readonly verification_status: string;
}

export interface PatientRegisterRow extends HQPatient {
  readonly available_actions: readonly string[];
}

export interface PatientRecord extends PatientRegisterRow {
  readonly communication_preference: string;
  readonly date_of_birth: string | null;
  readonly email: string | null;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone: string | null;
  readonly preferred_language: string;
  readonly preferred_name: string;
  readonly sensitive_fields_visible: boolean;
  readonly sex: string;
}

export interface PatientPageQuery {
  readonly page: number;
  readonly search: string;
  readonly state: 'active' | 'inactive' | 'all';
  readonly verification: string;
}

export interface PatientProfileUpdate {
  readonly communication_preference: string;
  readonly date_of_birth: string | null;
  readonly email?: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly phone?: string;
  readonly preferred_language: string;
  readonly preferred_name: string;
  readonly reason: string;
  readonly sex: string;
}

export interface PatientIntakeInput {
  readonly internal_reference_id: string;
  readonly patient_number: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly preferred_name: string;
  readonly date_of_birth: string | null;
  readonly sex: string;
  readonly phone: string;
  readonly email: string;
  readonly preferred_language: string;
  readonly communication_preference: string;
}

export interface PatientIdentifierItem {
  readonly expiry_date: string | null;
  readonly id: string;
  readonly identifier_type: string;
  readonly issue_date: string | null;
  readonly issuing_authority: string;
  readonly masked_value: string;
  readonly system: string;
  readonly verification_status: string;
}

export interface PatientIdentifierInput {
  readonly identifier_type: string;
  readonly value: string;
  readonly system: string;
  readonly issuing_authority: string;
  readonly issue_date: string | null;
  readonly expiry_date: string | null;
}

export interface HQPractitioner {
  readonly controlled_medicine_authority: boolean;
  readonly full_name: string;
  readonly id: string;
  readonly licence_status: string;
  readonly profession: string;
  readonly registration_number: string;
  readonly status: string;
  readonly verification_state: string;
}

export interface PractitionerIntakeInput {
  readonly first_name: string;
  readonly last_name: string;
  readonly professional_name: string;
  readonly registration_number: string;
  readonly profession: string;
  readonly licensing_body: string;
  readonly licence_issue_date: string | null;
  readonly licence_expiry_date: string | null;
  readonly prescribing_scope: readonly string[];
  readonly organization: string | null;
  readonly phone: string;
  readonly email: string;
}

export interface PractitionerVerificationInput {
  readonly verification_state: string;
  readonly licence_status: string;
  readonly verification_note: string;
  readonly evidence_reference: string;
}

export interface HQCustomer {
  readonly credit_status: string;
  readonly customer_number: string;
  readonly customer_type: string;
  readonly id: string;
  readonly legal_name: string;
  readonly risk_classification: string;
  readonly status: string;
}

export interface HQSku {
  readonly batch_tracking_required?: boolean;
  readonly product_kind?: "MEDICINE" | "SUPPLY" | "SERVICE";
  readonly sales_unit?: string;
  readonly package_description?: string;
  readonly tax_category?: string;
  readonly brand_name: string;
  readonly canonical_medicine_name: string;
  readonly default_barcode: string;
  readonly display_name: string;
  readonly id: string;
  readonly is_dispensable: boolean;
  readonly is_purchasable: boolean;
  readonly is_saleable: boolean;
  readonly sku_code: string;
  readonly status: string;
}

export interface HQSalesOrder {
  readonly currency: string;
  readonly customer_name: string;
  readonly id: string;
  readonly order_date: string;
  readonly order_number: string;
  readonly priority: number;
  readonly requested_delivery_date: string | null;
  readonly status: string;
  readonly total: Money;
}

export interface HQDispatch {
  readonly carrier: string;
  readonly customer_name: string;
  readonly dispatch_date: string | null;
  readonly dispatch_number: string;
  readonly expected_delivery_date: string | null;
  readonly id: string;
  readonly status: string;
}

export interface HQAuditEvent {
  readonly action: string;
  readonly actor: string;
  readonly correlation_id: string;
  readonly created_at: string;
  readonly id: string;
  readonly model_name: string;
  readonly object_id: string;
  readonly outcome: string;
}

export interface HQDocument {
  readonly content_type: string;
  readonly created_at: string;
  readonly id: string;
  readonly malware_scan_status: string;
  readonly original_name: string;
  readonly size_bytes: number;
}

export interface HQDomainEvent {
  readonly aggregate_type: string;
  readonly attempts: number;
  readonly created_at: string;
  readonly event_type: string;
  readonly id: string;
  readonly last_error: string;
  readonly status: string;
}

export interface HQNotification {
  readonly channel: string;
  readonly created_at: string;
  readonly id: string;
  readonly last_error: string;
  readonly recipient: string;
  readonly status: string;
  readonly template_code: string;
}

export interface HQCrosswalk {
  readonly created_at: string;
  readonly id: string;
  readonly migrated_at: string | null;
  readonly migration_batch: string;
  readonly source_entity_type: string;
  readonly source_system: string;
  readonly target_entity_type: string;
}

export type HQActionFieldType = 'checkbox' | 'hidden' | 'number' | 'select' | 'text' | 'textarea';

export interface HQActionField {
  readonly default: boolean | number | string;
  readonly label: string;
  readonly name: string;
  readonly options: readonly string[];
  readonly required: boolean;
  readonly type: HQActionFieldType;
}

export interface HQBusinessAction {
  readonly confirm: string;
  readonly fields: readonly HQActionField[];
  readonly key: string;
  readonly label: string;
  readonly method: 'POST';
  readonly path: string;
  readonly tone: 'danger' | 'primary' | 'warning';
}

export interface HQWorkMetric {
  readonly label: string;
  readonly value: string;
}

export interface HQWorkItem {
  readonly actions: readonly HQBusinessAction[];
  readonly detail: string;
  readonly id: string;
  readonly metrics: readonly HQWorkMetric[];
  readonly reference: string;
  readonly status: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly title: string;
}

export interface HQBusinessModule {
  readonly count?: number;
  readonly page?: number;
  readonly pages?: number;
  readonly page_size?: number;
  readonly description: string;
  readonly domain: string;
  readonly key: string;
  readonly records: readonly HQWorkItem[];
  readonly title: string;
}

export interface HQKnowledgeRelease {
  readonly id: string;
  readonly code: string;
  readonly version: string;
  readonly source: string;
  readonly source_version: string;
  readonly licence: string;
  readonly effective_date: string | null;
  readonly expires_at: string | null;
  readonly is_active: boolean;
  readonly classification: string;
  /** First twelve characters of the SHA-256, enough to compare by eye. */
  readonly checksum: string;
  /** Full SHA-256 digest for particulars / verification. */
  readonly checksum_full?: string;
}

export interface HQCodeSystem {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly url: string;
  readonly version: string;
  readonly content_mode: string;
  readonly is_global: boolean;
  readonly concept_count: number;
  readonly sample_concepts?: readonly { readonly code: string; readonly display: string }[];
}

export interface HQValueSet {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly url: string;
  readonly version: string;
  readonly is_global: boolean;
  readonly compose?: Record<string, unknown>;
}

export interface HQEncounter {
  readonly id: string;
  readonly patient_name: string | null;
  readonly patient_number?: string;
  readonly status: string;
  readonly encounter_class: string;
  readonly practitioner_name: string | null;
  readonly organization_name?: string;
  readonly location_name?: string;
  readonly start_time: string | null;
  readonly end_time: string | null;
  readonly reason_code: string;
}

export interface HQCondition {
  readonly id: string;
  readonly patient_name: string | null;
  readonly clinical_status: string;
  readonly verification_status: string;
  readonly category: string;
  readonly code: string;
  readonly system: string;
  readonly display: string;
  readonly onset_date: string | null;
  readonly recorded_date: string | null;
  readonly encounter_id: string;
}

export interface HQObservation {
  readonly id: string;
  readonly patient_name: string | null;
  readonly status: string;
  readonly category: string;
  readonly code: string;
  readonly system: string;
  readonly display: string;
  readonly effective_time: string | null;
  readonly value_quantity: string;
  readonly value_unit: string;
  readonly value_string: string;
  readonly interpretation: string;
  readonly encounter_id: string;
}

export type ClinicalIntakeKind = 'encounters' | 'conditions' | 'observations';

export type ClinicalIntakeInput = Readonly<Record<string, string | number | null>>;

export const ingestClinicalRecord = (
  kind: ClinicalIntakeKind,
  input: ClinicalIntakeInput,
  csrfToken: string,
  tenantId = '',
): Promise<HQEncounter | HQCondition | HQObservation> =>
  mutateJson<HQEncounter | HQCondition | HQObservation>(
    `/api/clinical/${kind}/`,
    'POST',
    input,
    csrfToken,
    tenantId,
  );

export interface HQFhirIdempotencyRecord {
  readonly id: string;
  readonly key: string;
  readonly resource_type: string;
  readonly operation: string;
  readonly resource_id: string;
  readonly state: string;
  readonly response_status: number | null;
  readonly request_hash: string;
  readonly request_hash_full?: string;
  readonly actor: string;
  readonly created_at: string;
}

export interface HQWorkspaceData {
  readonly business_modules: readonly HQBusinessModule[];
  readonly generated_at: string;
  readonly people: {
    readonly permissions?: {
      readonly register_patient: boolean;
      readonly view_identifiers: boolean;
      readonly manage_identifiers: boolean;
      readonly register_practitioner: boolean;
      readonly review_practitioner: boolean;
      readonly register_customer: boolean;
      readonly approve_customer: boolean;
    };
    readonly counts: {
      readonly active_customers: number;
      readonly active_patients: number;
      readonly customers: number;
      readonly patients: number;
      readonly practitioners: number;
      readonly verified_practitioners: number;
    };
    readonly customers: readonly HQCustomer[];
    readonly patients: readonly HQPatient[];
    readonly practitioners: readonly HQPractitioner[];
  };
  readonly catalogue: {
    readonly counts: {
      readonly active_skus: number;
      readonly manufacturers: number;
      readonly skus: number;
      readonly substances: number;
    };
    readonly skus: readonly HQSku[];
  };
  readonly commerce: {
    readonly counts: {
      readonly deliveries: number;
      readonly dispatches: number;
      readonly open_orders: number;
      readonly orders: number;
      readonly quotations: number;
      readonly returns: number;
    };
    readonly dispatches: readonly HQDispatch[];
    readonly orders: readonly HQSalesOrder[];
  };
  /**
   * Clinical decision support, terminology and encounters.
   *
   * These come through the workspace aggregate rather than /api/cds/,
   * /api/terminology/ and /api/clinical/, because those are capability-gated
   * and filter on the request's tenant -- so a platform administrator, who has
   * no tenant, gets a 403 from them and an empty list past it.
   */
  readonly clinical: {
    readonly counts: {
      readonly encounters: number;
      readonly conditions: number;
      readonly observations: number;
      readonly knowledge_releases: number;
      readonly active_knowledge_releases: number;
      readonly code_systems: number;
      readonly value_sets: number;
      readonly fhir_idempotency_records: number;
      readonly substitutions: number;
      readonly dispensing_labels: number;
    };
    readonly knowledge_releases: readonly HQKnowledgeRelease[];
    readonly code_systems: readonly HQCodeSystem[];
    readonly value_sets: readonly HQValueSet[];
    readonly encounters: readonly HQEncounter[];
    readonly conditions: readonly HQCondition[];
    readonly observations: readonly HQObservation[];
    readonly fhir_idempotency_records: readonly HQFhirIdempotencyRecord[];
  };
  readonly governance: {
    readonly counts: {
      readonly audit_events: number;
      readonly crosswalks: number;
      readonly documents: number;
      readonly domain_events: number;
      readonly failed_domain_events: number;
      readonly notifications: number;
      readonly pending_notifications: number;
    };
    readonly audit_events: readonly HQAuditEvent[];
    readonly crosswalks: readonly HQCrosswalk[];
    readonly documents: readonly HQDocument[];
    readonly domain_events: readonly HQDomainEvent[];
    readonly notifications: readonly HQNotification[];
  };
}

export class HQApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'HQApiError';
  }
}

export async function loadHQOverview(signal?: AbortSignal, tenantId = activeTenantContext): Promise<HQOverview> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}) },
  };
  if (signal) request.signal = signal;

  const response = await fetch('/api/hq/overview/', request);
  if (!response.ok) {
    throw new HQApiError(response.status, `HQ overview request failed with ${response.status}.`);
  }
  return (await response.json()) as HQOverview;
}

export interface ExecutiveMetric {
  readonly key: string;
  readonly title: string;
  readonly group: string;
  readonly basis: string;
  readonly source: string;
  readonly href: string;
  readonly action: string;
  readonly day_only: boolean;
  readonly priority: boolean;
  readonly count: number;
  readonly active?: number;
  readonly unvalued?: number;
  readonly amounts?: readonly { readonly currency: string; readonly amount: string }[];
}

export interface ExecutiveSnapshot {
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly demo: boolean;
  readonly date: string;
  readonly today: string;
  readonly period_start: string;
  readonly period_end: string;
  readonly time_zone: string;
  readonly generated_at: string;
  readonly metrics: readonly ExecutiveMetric[];
}

export interface ExecutiveRecord {
  readonly id: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly reference: string;
  readonly status: string;
  readonly context: string;
  readonly location: string;
  readonly date: string | null;
  readonly detail?: string;
  readonly currency?: string | null;
  readonly amount?: string | number | null;
  readonly batch?: string;
  readonly message?: string;
  readonly gross?: string | number;
  readonly refunds?: string | number;
}

function executiveGet<Data>(path: string, tenantId: string, query: URLSearchParams, signal: AbortSignal): Promise<Data> {
  return fetch(`/api/hq/executive/${path}?${query}`, {
    credentials: 'include', headers: { Accept: 'application/json', ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}) }, signal,
  }).then((response) => {
    if (!response.ok) throw new HQApiError(response.status, 'The Executive Dashboard data could not be loaded.');
    return response.json() as Promise<Data>;
  });
}

export function loadExecutiveSnapshot(tenantId: string, date: string, signal: AbortSignal) {
  return executiveGet<ExecutiveSnapshot>('', tenantId, new URLSearchParams({ date }), signal);
}

export async function loadExecutivePage(tenantId: string, query: WorkspacePageQuery, signal: AbortSignal): Promise<WorkspacePage<ExecutiveRecord>> {
  const [key, date = ''] = (query.scope ?? '').split(':');
  const page = await executiveGet<{ count: number; results: readonly ExecutiveRecord[] }>(
    `${encodeURIComponent(key ?? '')}/`, tenantId, new URLSearchParams({ date, page: String(query.page), search: query.search }), signal,
  );
  return { count: page.count, rows: page.results };
}

export function acknowledgeExecutiveNotification(id: string, tenantId: string, csrfToken: string) {
  return mutateJson<{ id: string; acknowledged_at: string }>(
    `/api/hq/executive/notifications/${encodeURIComponent(id)}/acknowledge/`, 'POST', {}, csrfToken, tenantId,
  );
}

export interface OverviewWorkItem {
  readonly id: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly reference: string;
  readonly status: string;
  readonly context: string;
  readonly updated_at: string;
}

export async function loadOverviewQueue(tenantId: string, query: WorkspacePageQuery, signal: AbortSignal): Promise<WorkspacePage<OverviewWorkItem>> {
  const parameters = new URLSearchParams({ search: query.search, page: String(query.page) });
  const response = await fetch(`/api/hq/overview/queues/${encodeURIComponent(query.scope ?? '')}/?${parameters}`, {
    credentials: 'include', headers: { Accept: 'application/json', ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}) }, signal,
  });
  if (!response.ok) throw new HQApiError(response.status, 'The Overview queue could not be loaded.');
  const data = (await response.json()) as { readonly results: readonly OverviewWorkItem[]; readonly count: number };
  return { rows: data.results, count: data.count };
}

export async function loadHQWorkspace(signal?: AbortSignal, business?: { readonly module: string; readonly q: string; readonly page: number; readonly pageSize?: number | undefined }, tenantId = activeTenantContext): Promise<HQWorkspaceData> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...(tenantId ? { 'X-Tenant-ID': tenantId } : {}) },
  };
  if (signal) request.signal = signal;

  const parameters = business ? `?${new URLSearchParams({
    business_module: business.module, business_q: business.q, business_page: String(business.page),
    ...(business.pageSize === undefined ? {} : { business_page_size: String(business.pageSize) }),
  })}` : '';
  const response = await fetch(`/api/hq/workspace/${parameters}`, request);
  if (!response.ok) {
    throw new HQApiError(response.status, `HQ workspace request failed with ${response.status}.`);
  }
  return (await response.json()) as HQWorkspaceData;
}

export async function executeHQBusinessAction(
  action: HQBusinessAction,
  item: HQWorkItem,
  csrfToken: string,
  values: Readonly<Record<string, boolean | number | string>>,
): Promise<unknown> {
  const actionTenantHeaders = tenantHeaders(item.tenant_id);
  const payload = expandActionValues(values);
  const response = await fetch(action.path, {
    body: JSON.stringify(payload),
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
      ...actionTenantHeaders,
    },
    method: action.method,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as unknown;
    const serviceMessage = apiErrorMessage(body);
    throw new HQApiError(
      response.status,
      serviceMessage ?? `Action failed with ${response.status}.`,
    );
  }
  return response.status === 204 ? null : response.json();
}

function apiErrorMessage(value: unknown): string | null {
  if (typeof value === 'string') return value;
  if (Array.isArray(value)) {
    const messages = value.map(apiErrorMessage).filter((message): message is string => Boolean(message));
    return messages.length ? messages.join(' ') : null;
  }
  if (!value || typeof value !== 'object') return null;
  const body = value as Record<string, unknown>;
  const primary = apiErrorMessage(body.error) ?? apiErrorMessage(body.detail);
  if (primary) return primary;
  const fields = Object.entries(body)
    .filter(([field]) => field !== 'request_id')
    .map(([field, error]) => {
      const message = apiErrorMessage(error);
      return message ? `${field.replace(/_/g, ' ')}: ${message}` : null;
    })
    .filter((message): message is string => Boolean(message));
  return fields.length ? fields.join(' ') : null;
}

function expandActionValues(
  values: Readonly<Record<string, boolean | number | string>>,
): Record<string, unknown> {
  const payload: Record<string, unknown> = {};
  for (const [name, value] of Object.entries(values)) {
    const separator = name.indexOf('.');
    if (separator === -1) {
      payload[name] = value;
      continue;
    }
    const group = name.slice(0, separator);
    const child = name.slice(separator + 1);
    const nested = (
      typeof payload[group] === 'object'
      && payload[group] !== null
      && !Array.isArray(payload[group])
    ) ? payload[group] as Record<string, unknown> : {};
    nested[child] = value;
    payload[group] = nested;
  }
  return payload;
}

/* ────────────────────────────────────────────────────────────────────────────
   Workbench collections
   
   The overview above is one aggregate call. These reach the individual
   collections so a section can show real rows rather than a count.
   
   Money arrives as strings and stays as strings. The backend serialises
   decimals as strings precisely because JSON's only number type is a binary
   float, and parsing them here would undo that -- 22000.00 becomes
   21999.999999999996 and a total that balanced on the server stops balancing on
   the screen. Formatting for display is a string operation.
   ──────────────────────────────────────────────────────────────────────────── */

/** A decimal amount, carried as text. Never parsed into a number. */
export type Money = string;

export interface Paginated<T> {
  readonly count?: number;
  readonly next?: string | null;
  readonly previous?: string | null;
  readonly results?: readonly T[];
}

/** Rows from a collection, whether or not pagination is switched on. */
export function collectionRows<T>(body: readonly T[] | Paginated<T>): readonly T[] {
  if (Array.isArray(body)) return body;
  return (body as Paginated<T>).results ?? [];
}

async function getCollection<T>(path: string, signal?: AbortSignal): Promise<readonly T[]> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders() },
  };
  if (signal) request.signal = signal;

  return getCompleteCollection<T>(path, request);
}

/** Preserve the collection contract: never silently drop later DRF pages.
 * Bounded and origin-checked because tenant headers must not follow an
 * arbitrary pagination URL. Large collections must use a paged workspace.
 */
async function getCompleteCollection<T>(path: string, request: RequestInit): Promise<readonly T[]> {
  const rows: T[] = [];
  const seen = new Set<string>();
  let next: string | null = path;
  while (next) {
    if (seen.has(next) || seen.size >= 100) throw new HQApiError(409, 'Collection paging exceeded its safe limit. Narrow the search or use a paged workspace.');
    seen.add(next);
    const response = await fetch(next, request);
    if (!response.ok) throw new HQApiError(response.status, `${path} failed with ${response.status}.`);
    const body = await response.json() as readonly T[] | Paginated<T>;
    rows.push(...collectionRows(body));
    const following = Array.isArray(body) ? null : (body as Paginated<T>).next;
    if (!following) { next = null; continue; }
    const url = new URL(following, window.location.origin);
    if (url.origin !== window.location.origin || !url.pathname.startsWith('/api/')) throw new HQApiError(409, 'Invalid collection pagination URL.');
    next = `${url.pathname}${url.search}`;
  }
  return rows;
}

async function getTenantCollection<T>(
  path: string,
  tenantId: string,
  signal?: AbortSignal,
): Promise<readonly T[]> {
  const request: RequestInit = {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...tenantHeaders(tenantId),
    },
  };
  if (signal) request.signal = signal;
  return getCompleteCollection<T>(path, request);
}

async function getTenantJson<T>(path: string, tenantId: string, signal?: AbortSignal): Promise<T> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
  };
  if (signal) request.signal = signal;
  const response = await fetch(path, request);
  if (!response.ok) throw new HQApiError(response.status, `${path} failed with ${response.status}.`);
  return (await response.json()) as T;
}

async function mutateJson<T>(
  path: string,
  method: 'PATCH' | 'POST',
  payload: unknown,
  csrfToken: string,
  tenantId = '',
): Promise<T> {
  const response = await fetch(path, {
    body: JSON.stringify(payload),
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
      ...tenantHeaders(tenantId),
    },
    method,
  });
  if (!response.ok) {
    const body = await response.json().catch(() => null) as unknown;
    throw new HQApiError(
      response.status,
      apiErrorMessage(body) ?? `${path} failed with ${response.status}.`,
    );
  }
  return (await response.json()) as T;
}

export interface LegacySetupReview {
  readonly item_kind?: string;
  readonly sales_unit?: string;
  readonly pack_description?: string;
  readonly confirmed_price?: string | null;
  readonly confirmed_cost?: string | null;
  readonly counted_quantity?: string | null;
  readonly counted_on?: string | null;
  readonly tax_category?: string;
  readonly master_catalogue_code?: string;
  readonly ppb_registration_number?: string;
  readonly barcode?: string;
  readonly notes?: string;
  readonly excluded?: boolean;
  readonly opening_sku_code?: string;
  readonly opening_storage?: 'AMBIENT' | 'COLD_CHAIN';
  readonly opening_tax_inclusive?: boolean;
  readonly opening_branch?: string;
  readonly opening_quarantine?: string;
  readonly batches?: readonly { readonly batch_number: string; readonly expiry_date: string; readonly quantity: string }[];
}

export interface LegacySetupItem {
  readonly catalogue_cells?: readonly string[];
  readonly count_confirmation?: {
    readonly counted_on: string;
    readonly confirmed_at: string;
    readonly branch: string;
    readonly branch_id: string;
  } | null;
  readonly completion?: {
    readonly phase: string;
    readonly sku_id: string;
    readonly sku_code: string;
    readonly branch_id: string;
    readonly price_version_id: string;
    readonly staged_by: string;
    readonly destination_location_id?: string;
  };
  readonly id: string;
  readonly import_id?: string;
  readonly import_code?: string;
  readonly source_date?: string;
  readonly source_key: string;
  readonly source_row: number;
  readonly legacy_code: string;
  readonly proposed_sku_code: string;
  readonly assigned_sku_code?: string;
  readonly source_name: string;
  readonly display_name?: string;
  readonly source_uom: string;
  readonly source_cost: string;
  readonly source_price: string;
  readonly source_quantity: string;
  readonly source_product: {
    readonly page?: number;
    readonly file?: string;
    readonly filename?: string;
    readonly source_row?: number;
    readonly format?: string;
    readonly raw?: Readonly<Record<string, unknown>>;
    readonly upload_canonical?: Readonly<Record<string, string | null>>;
  };
  readonly source_stock: { readonly page?: number; readonly file?: string; readonly raw?: Readonly<Record<string, unknown>> };
  readonly source_issues: readonly string[];
  readonly review: LegacySetupReview;
  readonly national_candidates?: readonly Pick<GovernmentCatalogueMedicine,
    'code' | 'generic_name' | 'brand_name' | 'dosage_form' | 'strength' | 'manufacturer_name'>[];
  readonly status: string;
  readonly missing_details: readonly string[];
  readonly updated_at: string;
  readonly saleable: false;
}

export interface LegacySetupPage {
  readonly catalogue_headings?: readonly string[];
  readonly summary: { readonly total: number; readonly positive_stock: number; readonly negative_stock: number; readonly details_complete: number; readonly excluded: number };
  readonly count: number;
  readonly page: number;
  readonly pages: number;
  readonly source_date: string | null;
  readonly can_edit: boolean;
  readonly can_lock_catalogue: boolean;
  readonly can_stage_opening_file?: boolean;
  readonly can_release_opening_file?: boolean;
  readonly catalogue_lock: {
    readonly is_locked: boolean;
    readonly version: number;
    readonly item_count: number;
    readonly content_sha256: string;
    readonly locked_at: string | null;
  };
  readonly imports?: readonly {
    readonly id: string;
    readonly code: string;
    readonly source_date: string;
    readonly source_filename: string;
    readonly item_count: number;
  }[];
  readonly results: readonly LegacySetupItem[];
}

export async function loadLegacySetup(q: string, stock: string, page: number, signal?: AbortSignal, tenantId = '', pageSize?: number, sort = ''): Promise<LegacySetupPage> {
  const params = new URLSearchParams({ q, stock, page: String(page) });
  if (pageSize !== undefined) params.set('page_size', String(pageSize));
  if (sort) params.set('sort', sort);
  const response = await fetch(`/api/medicines/initial-setup/?${params}`, {
    credentials: 'include', headers: { Accept: 'application/json', ...tenantHeaders(tenantId) }, ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new HQApiError(response.status, `Initial item setup could not be loaded (${response.status}).`);
  return await response.json() as LegacySetupPage;
}

export const addTenantSetupItem = (payload: {
  readonly request_id: string;
  readonly name: string;
  readonly item_kind: string;
  readonly sales_unit: string;
  readonly pack_description: string;
  readonly barcode: string;
  readonly ppb_registration_number: string;
  readonly master_catalogue_code?: string;
}, csrfToken: string, tenantId = '') => mutateJson<LegacySetupItem>(
  '/api/medicines/initial-setup/add/', 'POST', payload, csrfToken, tenantId,
);

export interface TenantItemImportResult {
  readonly dry_run: boolean;
  readonly received: number;
  readonly valid: boolean;
  readonly errors: readonly { readonly row: number; readonly field: string; readonly value: string; readonly message: string }[];
  readonly warnings?: readonly { readonly row: number; readonly field: string; readonly value: string; readonly message: string }[];
  readonly ready_to_stage: number;
  readonly created: number;
  readonly existing: number;
  readonly import_id: string | null;
  readonly import_code: string | null;
}

export const importTenantItemList = (
  rows: readonly Readonly<Record<string, unknown>>[],
  sourceDate: string,
  sourceFilename: string,
  dryRun: boolean,
  csrfToken: string,
  tenantId = '',
  columnMapping?: Readonly<Record<string, string>>,
) => mutateJson<TenantItemImportResult>('/api/medicines/initial-setup/import/', 'POST', {
  rows, source_date: sourceDate, source_filename: sourceFilename, dry_run: dryRun,
  ...(columnMapping ? { column_mapping: columnMapping } : {}),
}, csrfToken, tenantId);

export const setTenantItemCatalogueLock = (
  action: 'lock' | 'unlock', reason: string, csrfToken: string, tenantId = '',
) => mutateJson<LegacySetupPage['catalogue_lock']>('/api/medicines/initial-setup/catalogue-lock/', 'POST', {
  action, reason,
}, csrfToken, tenantId);

export async function downloadOpeningStocktakeTemplate(tenantId = '', importId = ''): Promise<void> {
  const params = new URLSearchParams();
  if (importId) params.set('import_id', importId);
  await downloadItemSetupCsv(
    `/api/medicines/initial-setup/stocktake-template/${params.size ? `?${params}` : ''}`,
    tenantId, 'tibatrace-opening-stocktake.csv', 'The opening stock-take sheet could not be downloaded.',
  );
}

export async function downloadStarterItemCatalogue(tenantId = ''): Promise<void> {
  await downloadItemSetupCsv(
    '/api/medicines/initial-setup/starter-item-template/?layout=item-master', tenantId,
    'tibatrace-starter-item-list.csv', 'The starter item list could not be downloaded.',
  );
}

export async function downloadTenantItemCatalogue(tenantId: string, source: 'tenant' | 'blank'): Promise<void> {
  await downloadItemSetupCsv(
    `/api/medicines/initial-setup/item-list/?source=${source}`,
    tenantId, source === 'blank' ? 'tibatrace-universal-items-template.csv' : 'tibatrace-item-list.csv',
    'The item list could not be downloaded.',
  );
}

export interface OpeningStockResult {
  readonly preview_token: string;
  readonly dry_run: boolean;
  readonly replayed?: boolean;
  readonly staged?: number;
  readonly pending?: number;
  readonly corrections?: number;
  readonly ready?: number;
  readonly items: readonly {
    readonly id?: string;
    readonly row?: number;
    readonly code: string;
    readonly name?: string;
    readonly status: string;
    readonly issues: readonly string[];
    readonly counted_quantity?: string;
    readonly sales_unit?: string;
    readonly national_medicine_code?: string;
    readonly batches?: LegacySetupReview['batches'];
  }[];
}

export async function downloadOpeningFileTemplate(tenantId: string, source: 'blank' | 'pending' | 'starter'): Promise<void> {
  const query = source === 'starter' ? 'source=starter' : `prefill=${source === 'pending'}`;
  await downloadItemSetupCsv(
    `/api/medicines/initial-setup/opening-file/template/?${query}`,
    tenantId, 'tibatrace-opening-stock-upload.csv', 'The opening-stock template could not be downloaded.',
  );
}

export const runOpeningStockFile = (
  mode: 'upload' | 'release', payload: Readonly<Record<string, unknown>>, csrfToken: string, tenantId: string,
) => mutateJson<OpeningStockResult>(
  `/api/medicines/initial-setup/opening-file/${mode === 'release' ? 'release/' : ''}`,
  'POST', payload, csrfToken, tenantId,
);

export const confirmPreviousOpeningCount = (
  payload: { readonly branch_id: string; readonly counted_on: string; readonly reason: string },
  csrfToken: string,
  tenantId: string,
) => mutateJson<{ readonly counted_on: string; readonly confirmed: number; readonly skipped: number }>(
  '/api/medicines/initial-setup/confirm-count/', 'POST', payload, csrfToken, tenantId,
);

async function downloadItemSetupCsv(path: string, tenantId: string, fallbackFilename: string, errorMessage: string, accept = 'text/csv'): Promise<void> {
  const response = await fetch(path, {
    credentials: 'include', headers: { Accept: accept, ...tenantHeaders(tenantId) },
  });
  if (!response.ok) throw new HQApiError(response.status,
    apiErrorMessage(await response.json().catch(() => null)) ?? errorMessage);
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const filename = /filename="([^"]+)"/.exec(disposition)?.[1] || fallbackFilename;
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.download = filename;
  link.click();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
}

export const saveLegacySetupReview = (item: LegacySetupItem, review: LegacySetupReview, csrfToken: string, tenantId = '') =>
  mutateJson<LegacySetupItem>(`/api/medicines/initial-setup/${encodeURIComponent(item.id)}/review/`, 'POST',
    { review, expected_updated_at: item.updated_at }, csrfToken, tenantId);

export const saveLegacySetupDisplayName = (item: LegacySetupItem, displayName: string, csrfToken: string, tenantId = '') =>
  mutateJson<LegacySetupItem>(`/api/medicines/initial-setup/${encodeURIComponent(item.id)}/display-name/`, 'POST',
    { display_name: displayName, expected_updated_at: item.updated_at }, csrfToken, tenantId);

export const stageLegacySetup = (item: LegacySetupItem, values: { readonly sku_id?: string | null; readonly branch_id: string; readonly quarantine_location_id: string; readonly product_match_confirmed: boolean; readonly unit_match_confirmed: boolean; readonly storage_requirement: string; readonly tax_inclusive: boolean; readonly reason: string }, csrfToken: string, tenantId = '') =>
  mutateJson<LegacySetupItem>(`/api/medicines/initial-setup/${encodeURIComponent(item.id)}/stage/`, 'POST', { ...values, expected_updated_at: item.updated_at }, csrfToken, tenantId);

export const releaseLegacySetup = (item: LegacySetupItem, destination_location_id: string, reason: string, csrfToken: string, tenantId = '') =>
  mutateJson<LegacySetupItem>(`/api/medicines/initial-setup/${encodeURIComponent(item.id)}/release/`, 'POST', { destination_location_id, reason, expected_updated_at: item.updated_at }, csrfToken, tenantId);

/* ── tenant management ────────────────────────────────────────────────────── */

export interface TenantInput {
  readonly country_code: string;
  readonly metadata?: Readonly<Record<string, unknown>>;
  readonly name: string;
  readonly slug: string;
  readonly time_zone: string;
}

export const loadTenants = (signal?: AbortSignal) =>
  getCollection<TenantWorkspace>('/api/tenancy/tenants/', signal);

/* ── pharmacy network ─────────────────────────────────────────────────────── */

/**
 * A pharmacy's regulatory and commercial record.
 *
 * `licence_is_current` is derived server-side rather than computed here: an
 * expiry is only meaningful against the pharmacy's own date, and the client's
 * clock is not that.
 */
export interface PharmacyProfile {
  readonly legal_name: string;
  readonly business_registration_number: string;
  readonly kra_pin: string;
  readonly ppb_premises_licence_number: string;
  readonly ppb_licence_expiry: string | null;
  readonly superintendent_name: string;
  readonly superintendent_ppb_number: string;
  /**
   * Where the licence data came from. PPB is the registrar; these fields are a
   * copy of its record. Until that integration exists every row is MANUAL.
   */
  readonly licence_source: 'MANUAL' | 'PPB_API';
  readonly licence_last_verified_at: string | null;
  /**
   * Whether the registrar confirmed it, or a person typed it. Deliberately not
   * the same question as `licence_is_current`: a hand-entered licence can be
   * current and wrong at once.
   */
  readonly licence_is_registrar_confirmed: boolean;
  readonly primary_contact_name: string;
  readonly primary_contact_email: string;
  readonly primary_contact_phone: string;
  readonly onboarding_started_at: string | null;
  readonly activated_at: string | null;
  readonly terminated_at: string | null;
  readonly notes: string;
  readonly licence_is_current: boolean;
  readonly days_until_licence_expiry: number | null;
}

export type PharmacyStatus =
  | 'PROSPECT' | 'ONBOARDING' | 'ACTIVE' | 'SUSPENDED' | 'TERMINATED';

export interface Pharmacy {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: PharmacyStatus;
  readonly country_code: string;
  readonly time_zone: string;
  readonly created_at: string;
  readonly profile: PharmacyProfile | null;
  /**
   * What this pharmacy may legitimately do next, decided by the server.
   * The UI renders exactly these, so a button can never offer a transition the
   * service will refuse.
   */
  readonly available_transitions: readonly PharmacyStatus[];
  readonly branch_count: number;
}

export interface PharmacyLifecycleEvent {
  readonly id: string;
  readonly from_state: string;
  readonly to_state: string;
  /** Null means the platform acted, not that nobody is accountable. */
  readonly actor_name: string | null;
  readonly reason: string;
  readonly occurred_at: string;
  readonly context: Readonly<Record<string, unknown>>;
}

export interface PharmacyRegistrationInput {
  readonly name: string;
  readonly slug: string;
  readonly legal_name: string;
  readonly country_code?: string;
  readonly time_zone?: string;
  readonly business_registration_number?: string;
  readonly ppb_premises_licence_number?: string;
  readonly ppb_licence_expiry?: string | null;
  readonly superintendent_name?: string;
  readonly superintendent_ppb_number?: string;
  readonly primary_contact_name?: string;
  readonly primary_contact_email?: string;
  readonly primary_contact_phone?: string;
}

export interface BeginOnboardingInput {
  readonly organization_name: string;
  readonly organization_code: string;
  readonly branch_name: string;
  readonly branch_code: string;
}

const pharmacyPath = (id: string, suffix = '') =>
  `/api/pharmacy-network/pharmacies/${encodeURIComponent(id)}/${suffix}`;

export const loadPharmacies = (signal?: AbortSignal) =>
  getCollection<Pharmacy>('/api/pharmacy-network/pharmacies/', signal);

export const loadPharmacyLifecycle = (id: string, signal?: AbortSignal) =>
  getCollection<PharmacyLifecycleEvent>(pharmacyPath(id, 'lifecycle/'), signal);

/** Registers a PROSPECT. It cannot trade until provisioned and licensed. */
export const registerPharmacy = (
  values: PharmacyRegistrationInput,
  csrfToken: string,
) => mutateJson<Pharmacy>('/api/pharmacy-network/pharmacies/', 'POST', values, csrfToken);

/** Provisions the organization and first branch, and moves to ONBOARDING. */
export const beginPharmacyOnboarding = (
  id: string,
  values: BeginOnboardingInput,
  csrfToken: string,
) => mutateJson<Pharmacy>(pharmacyPath(id, 'begin-onboarding/'), 'POST', values, csrfToken);

/** Repairs an already-active legacy tenant that predates branch provisioning. */
export const repairPharmacyInitialSetup = (
  id: string,
  values: BeginOnboardingInput,
  csrfToken: string,
) => mutateJson<Pharmacy>(pharmacyPath(id, 'repair-initial-setup/'), 'POST', values, csrfToken);

/** Refused unless the premises licence is current and a superintendent is named. */
export const activatePharmacy = (id: string, reason: string, csrfToken: string) =>
  mutateJson<Pharmacy>(pharmacyPath(id, 'activate/'), 'POST', { reason }, csrfToken);

export const suspendPharmacy = (id: string, reason: string, csrfToken: string) =>
  mutateJson<Pharmacy>(pharmacyPath(id, 'suspend/'), 'POST', { reason }, csrfToken);

export const reinstatePharmacy = (id: string, reason: string, csrfToken: string) =>
  mutateJson<Pharmacy>(pharmacyPath(id, 'reinstate/'), 'POST', { reason }, csrfToken);

export const terminatePharmacy = (id: string, reason: string, csrfToken: string) =>
  mutateJson<Pharmacy>(pharmacyPath(id, 'terminate/'), 'POST', { reason }, csrfToken);

/** Routine paperwork: recording a renewed licence is not a state change. */
export const updatePharmacyProfile = (
  id: string,
  values: Partial<PharmacyProfile>,
  csrfToken: string,
) => mutateJson<Pharmacy>(pharmacyPath(id, 'profile/'), 'PATCH', values, csrfToken);

/* ── procurement cockpit ──────────────────────────────────────────────────── */

export interface ProcurementSupplier {
  readonly id: string;
  readonly supplier_code: string;
  readonly legal_name: string;
  readonly trading_name: string;
  readonly contact_email: string;
  readonly contact_phone: string;
  readonly payment_terms: string;
  readonly default_currency: string;
  readonly eligibility_reasons: readonly string[];
  readonly purchase_eligible: boolean;
  readonly status: string;
  readonly risk_category: string;
  readonly suspension_reason: string;
}

export interface SupplierQualification {
  readonly id: string;
  readonly supplier: string;
  readonly supplier_code: string;
  readonly qualification_type: string;
  readonly licence_number: string;
  readonly issuing_authority: string;
  readonly effective_date: string;
  readonly expiry_date: string;
  readonly verification_status: string;
}

export interface ProcurementRequisitionLine {
  readonly id: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly requested_quantity: number;
  readonly approved_quantity: number;
  readonly outstanding_quantity: number;
  readonly purchase_unit: string;
  readonly status: string;
}

export interface ProcurementRequisition {
  readonly id: string;
  readonly requisition_number: string;
  readonly requesting_branch: string;
  readonly requesting_branch_name: string;
  readonly requested_delivery_date: string;
  readonly priority: string;
  readonly justification: string;
  readonly status: string;
  readonly lines: readonly ProcurementRequisitionLine[];
  readonly created_at: string;
}

export interface ProcurementOrderLine {
  readonly id: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly ordered_quantity: number;
  readonly received_quantity: number;
  readonly rejected_quantity: number;
  readonly unit_price: Money;
  readonly total_price: Money;
  readonly purchase_unit: string;
  readonly requires_cold_chain: boolean;
}

export interface ProcurementOrder {
  readonly id: string;
  readonly po_number: string;
  readonly supplier: string;
  readonly supplier_name: string;
  readonly originating_requisition: string | null;
  readonly ordering_branch: string;
  readonly order_date: string;
  readonly expected_delivery_date: string;
  readonly currency: string;
  readonly total_gross: Money;
  readonly status: string;
  readonly lines: readonly ProcurementOrderLine[];
}

export interface ProcurementReceiptLine {
  readonly id: string;
  readonly po_line: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly delivered_quantity: number;
  readonly accepted_quantity: number;
  readonly quarantined_quantity: number;
  readonly rejected_quantity: number;
  readonly discrepancy_reason: string;
}

export interface ProcurementReceipt {
  readonly id: string;
  readonly grn_number: string;
  readonly purchase_order: string;
  readonly supplier: string;
  readonly receiving_branch: string;
  readonly delivery_note_number: string;
  readonly arrival_time: string;
  readonly status: string;
  readonly discrepancy_summary: string;
  readonly lines: readonly ProcurementReceiptLine[];
}

export interface ProcurementBatch {
  readonly id: string;
  readonly grn_line: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly manufacturer_batch_number: string;
  readonly manufacture_date: string | null;
  readonly expiry_date: string | null;
  readonly received_quantity: number;
  readonly accepted_quantity: number;
  readonly quarantined_quantity: number;
  readonly rejected_quantity: number;
  readonly quality_status: string;
  readonly temperature_excursion: boolean;
  readonly quality_decision?: { readonly id?: string; readonly revision?: number; readonly outcome: string; readonly inspector: string; readonly reason: string; readonly evidence_reference: string } | null;
}

export interface ProcurementInspection {
  readonly id: string;
  readonly goods_receipt: string;
  readonly decision: string;
  readonly reason: string;
  readonly inspected_at: string;
}

export interface ProcurementReturn {
  readonly expected_credit?: string | null;
  readonly credit_amount?: string | null;
  readonly credit_reference?: string;
  readonly credit_variance_reason?: string;
  readonly id: string;
  readonly return_number: string;
  readonly goods_receipt: string;
  readonly supplier: string;
  readonly status: string;
  readonly reason: string;
  readonly lines: readonly {
    readonly id: string;
    readonly sku: string;
    readonly sku_code: string;
    readonly quantity: number;
  }[];
}

export interface ProcurementMatch {
  readonly id: string;
  readonly purchase_order: string;
  readonly goods_receipt: string;
  readonly invoice_reference: string;
  readonly matching_status: string;
  readonly quantity_variance: number;
  readonly price_variance: Money;
}

export interface ProcurementLocation {
  readonly id: string;
  readonly name: string;
  readonly code?: string;
  readonly branch?: string;
  readonly location_type: string;
  readonly status: string;
  readonly quarantine_capability?: boolean;
}

export interface ProcurementSku {
  readonly id: string;
  readonly sku_code: string;
  readonly display_name: string;
  readonly status: string;
  readonly expiry_tracking_required?: boolean;
  readonly unit?: string;
}

export interface ProcurementData {
  readonly batches: readonly ProcurementBatch[];
  readonly inspections: readonly ProcurementInspection[];
  readonly inventoryLocations: readonly ProcurementLocation[];
  readonly locations: readonly ProcurementLocation[];
  readonly matches: readonly ProcurementMatch[];
  readonly orders: readonly ProcurementOrder[];
  readonly qualifications: readonly SupplierQualification[];
  readonly receipts: readonly ProcurementReceipt[];
  readonly requisitions: readonly ProcurementRequisition[];
  readonly returns: readonly ProcurementReturn[];
  readonly skus: readonly ProcurementSku[];
  readonly suppliers: readonly ProcurementSupplier[];
}

interface ProcurementContext {
  readonly inventory_locations: readonly ProcurementLocation[];
  readonly locations: readonly ProcurementLocation[];
  readonly skus: readonly ProcurementSku[];
}

async function loadProcurementContext(
  tenantId: string,
  signal?: AbortSignal,
): Promise<ProcurementContext> {
  const request: RequestInit = {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'X-Tenant-ID': tenantId,
    },
  };
  if (signal) request.signal = signal;
  const response = await fetch('/api/procurement/context/', request);
  if (!response.ok) {
    throw new HQApiError(response.status, `Procurement context failed with ${response.status}.`);
  }
  return (await response.json()) as ProcurementContext;
}

export async function loadProcurementData(
  tenantId: string,
  signal?: AbortSignal,
): Promise<ProcurementData> {
  const [
    suppliers,
    qualifications,
    requisitions,
    orders,
    receipts,
    batches,
    inspections,
    returns,
    matches,
    context,
  ] = await Promise.all([
    getTenantCollection<ProcurementSupplier>('/api/procurement/suppliers/', tenantId, signal),
    getTenantCollection<SupplierQualification>('/api/procurement/supplier-qualifications/', tenantId, signal),
    getTenantCollection<ProcurementRequisition>('/api/procurement/requisitions/', tenantId, signal),
    getTenantCollection<ProcurementOrder>('/api/procurement/purchase-orders/', tenantId, signal),
    getTenantCollection<ProcurementReceipt>('/api/procurement/goods-receipts/', tenantId, signal),
    getTenantCollection<ProcurementBatch>('/api/procurement/received-batches/', tenantId, signal),
    getTenantCollection<ProcurementInspection>('/api/procurement/inspections/', tenantId, signal),
    getTenantCollection<ProcurementReturn>('/api/procurement/supplier-returns/', tenantId, signal),
    getTenantCollection<ProcurementMatch>('/api/procurement/matching/', tenantId, signal),
    loadProcurementContext(tenantId, signal),
  ]);
  return {
    batches,
    inspections,
    inventoryLocations: context.inventory_locations,
    locations: context.locations,
    matches,
    orders,
    qualifications,
    receipts,
    requisitions,
    returns,
    skus: context.skus,
    suppliers,
  };
}

export const procurementCommand = <T>(
  path: string,
  payload: unknown,
  tenantId: string,
  csrfToken: string,
) => mutateJson<T>(path, 'POST', payload, csrfToken, tenantId);

/* ── insurance ─────────────────────────────────────────────────────────────── */

export interface InsuranceClaim {
  readonly id: string;
  readonly claim_number: string;
  readonly insurer_code: string;
  /** Masked to its last four digits by the server. */
  readonly membership_number: string;
  /** Four independent dimensions. Never collapse these into one status. */
  readonly submission_state: string;
  readonly adjudication_state: string;
  readonly payment_state: string;
  readonly reconciliation_state: string;
  readonly claimed_gross_amount: Money;
  readonly approved_amount: Money;
  readonly patient_copay_amount: Money;
  readonly insurer_payable_amount: Money;
  readonly paid_amount: Money;
  readonly outstanding_amount: Money;
  readonly is_receivable: boolean;
  readonly currency: string;
}

export interface ClaimIntakeSupplyLine {
  readonly sku_id: string;
  readonly sku_code: string;
  readonly display_name: string;
  readonly quantity: string;
  readonly unit: string;
}

export interface ClaimIntakeCoverage {
  readonly id: string;
  readonly insurer_code: string;
  readonly insurer_name: string;
  readonly scheme_name: string;
  readonly membership_number: string;
}

export interface ClaimIntakeSupply {
  readonly id: string;
  readonly supply_number: string;
  readonly dispensing_number: string;
  readonly supplied_at: string;
  readonly status: string;
  readonly coverage_options: readonly ClaimIntakeCoverage[];
  readonly blocked_reason: string;
  readonly lines: readonly ClaimIntakeSupplyLine[];
}

export interface CreateDraftClaimFromSupplyInput {
  readonly supply_id: string;
  readonly coverage_id: string;
  readonly claim_number: string;
  readonly pricing_reference: string;
  readonly unit_prices: Readonly<Record<string, string>>;
}

export const loadClaimIntakeSupplies = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<ClaimIntakeSupply>('/api/insurance/claims/intake-supplies/', tenantId, signal);

export const createDraftClaimFromSupply = (
  input: CreateDraftClaimFromSupplyInput,
  tenantId: string,
  csrfToken: string,
) => mutateJson<InsuranceClaim>('/api/insurance/claims/from-supply/', 'POST', input, csrfToken, tenantId);

export interface Insurer {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly integration_adapter: string;
  readonly environment: string;
  readonly status: string;
  /** Whether an adapter is actually implemented, not merely configured. */
  readonly adapter_registered: boolean;
}

export const loadInsurers = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<Insurer>('/api/insurance/insurers/', tenantId, signal);

export interface CreateInsurerInput {
  readonly code: string;
  readonly name: string;
  readonly insurer_type?: string | undefined;
  readonly integration_adapter: string;
  readonly environment: string;
  readonly status?: string | undefined;
}

export const createInsurer = (
  input: CreateInsurerInput,
  csrfToken: string,
  tenantId = '',
): Promise<Insurer> =>
  mutateJson<Insurer>('/api/insurance/insurers/', 'POST', input, csrfToken, tenantId);

export interface InsuranceCoverageSetupOptions {
  readonly insurers: readonly Insurer[];
  readonly patients: readonly { readonly id: string; readonly patient_number: string; readonly full_name: string }[];
  readonly skus: readonly { readonly id: string; readonly sku_code: string; readonly display_name: string; readonly unit: string }[];
}

export interface InsuranceCoverageSetupInput {
  readonly insurer_id: string;
  readonly scheme_code: string;
  readonly scheme_name: string;
  readonly plan_code: string;
  readonly plan_name: string;
  readonly patient_id: string;
  readonly membership_number: string;
  readonly principal_name: string;
  readonly contact_phone: string;
  readonly email: string;
  readonly valid_from: string;
  readonly valid_to: string;
  readonly relationship: string;
  readonly dependent_code: string;
  readonly annual_limit: string;
  readonly copay_amount: string;
  readonly coinsurance_percentage: string;
  readonly item_mappings: readonly { readonly sku_id: string; readonly insurer_item_code: string; readonly insurer_item_name: string }[];
}

export const loadInsuranceCoverageSetupOptions = (tenantId: string, signal?: AbortSignal) =>
  getTenantJson<InsuranceCoverageSetupOptions>('/api/insurance/insurers/setup-options/', tenantId, signal);

export const createInsuranceCoverageSetup = (
  input: InsuranceCoverageSetupInput,
  tenantId: string,
  csrfToken: string,
) => mutateJson<InsuranceCoverage>('/api/insurance/insurers/setup-coverage/', 'POST', input, csrfToken, tenantId);

/** Claims the insurer agreed to pay and has not paid. The money owed. */
export const loadApprovedUnpaidClaims = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<InsuranceClaim>('/api/insurance/claims/approved-unpaid/', tenantId, signal);

/**
 * Sent, acknowledged, still undecided.
 *
 * Deliberately a separate call from approved-unpaid: one is chased with the
 * insurer, the other is chased for payment, and showing them together is how
 * transport acceptance starts looking like a debt.
 */
export const loadClaimsAwaitingDecision = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<InsuranceClaim>('/api/insurance/claims/awaiting-decision/', tenantId, signal);

/** Everything blocked on this end rather than on the insurer. */
export const loadClaimsNeedingAttention = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<InsuranceClaim>('/api/insurance/claims/needs-attention/', tenantId, signal);

export interface InsuranceRemittance {
  readonly id: string;
  readonly remittance_number: string;
  readonly insurer_code: string;
  readonly total_remitted_amount: string;
  readonly payment_reference: string;
  readonly remittance_date: string;
  readonly status: string;
  readonly unmatched_lines: number;
}

export interface ClaimRejection {
  readonly id: string;
  readonly claim_number: string;
  readonly rejection_code: string;
  readonly reason_description: string;
  readonly resubmission_eligible: boolean;
  readonly operator_action: string;
  readonly resolved: boolean;
  readonly created_at: string;
}

export interface InsuranceCoverage {
  readonly id: string;
  readonly membership_number: string;
  readonly relationship: string;
  readonly valid_from: string;
  readonly valid_to: string;
  readonly status: string;
  readonly remaining_limit: string;
  readonly copay_amount: string;
  readonly coinsurance_percentage: string;
}

export const loadRemittances = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<InsuranceRemittance>('/api/insurance/remittances/', tenantId, signal);

export const loadRejections = (tenantId: string, unresolvedOnly = true, signal?: AbortSignal) =>
  getTenantCollection<ClaimRejection>(
    unresolvedOnly ? '/api/insurance/rejections/?unresolved=true' : '/api/insurance/rejections/',
    tenantId,
    signal,
  );

export const loadCoverages = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<InsuranceCoverage>('/api/insurance/coverages/', tenantId, signal);

/* ── tenancy & counterparty customers ─────────────────────────────────────── */

export const createPatient = (input: PatientIntakeInput, csrfToken: string, tenantId = '') =>
  mutateJson<HQPatient>('/api/patients/', 'POST', input, csrfToken, tenantId);

export const loadPatientPage = (tenantId: string, query: PatientPageQuery, signal?: AbortSignal) => {
  const params = new URLSearchParams({
    page: String(query.page),
    page_size: '25',
    q: query.search,
    state: query.state,
  });
  if (query.verification) params.set('verification', query.verification);
  return getTenantJson<Paginated<PatientRegisterRow>>(`/api/patients/?${params}`, tenantId, signal).then((page) => ({
    rows: collectionRows(page),
    count: page.count ?? 0,
  }));
};

export const loadPatientRecord = (patientId: string, tenantId: string, signal?: AbortSignal) =>
  getTenantJson<PatientRecord>(`/api/patients/${encodeURIComponent(patientId)}/`, tenantId, signal);

export const updatePatientProfile = (
  patientId: string,
  input: PatientProfileUpdate,
  csrfToken: string,
  tenantId: string,
) => mutateJson<PatientRecord>(
  `/api/patients/${encodeURIComponent(patientId)}/profile/`,
  'PATCH',
  input,
  csrfToken,
  tenantId,
);

export const setPatientRecordState = (
  patientId: string,
  isActive: boolean,
  reason: string,
  csrfToken: string,
  tenantId: string,
) => mutateJson<PatientRecord>(
  `/api/patients/${encodeURIComponent(patientId)}/record-state/`,
  'POST',
  { is_active: isActive, reason },
  csrfToken,
  tenantId,
);

export const loadPatientIdentifiers = (patientId: string, tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<PatientIdentifierItem>(
    `/api/patients/${encodeURIComponent(patientId)}/identifiers/`,
    tenantId,
    signal,
  );

export const addPatientIdentifier = (
  patientId: string,
  input: PatientIdentifierInput,
  csrfToken: string,
  tenantId: string,
) => mutateJson<PatientIdentifierItem>(
  `/api/patients/${encodeURIComponent(patientId)}/identifiers/`,
  'POST',
  input,
  csrfToken,
  tenantId,
);

export const verifyPatientIdentifier = (
  patientId: string,
  identifierId: string,
  input: { readonly verification_status: string; readonly verification_note: string; readonly evidence_reference: string },
  csrfToken: string,
  tenantId: string,
) => mutateJson<PatientIdentifierItem>(
  `/api/patients/${encodeURIComponent(patientId)}/identifiers/${encodeURIComponent(identifierId)}/verify/`,
  'POST',
  input,
  csrfToken,
  tenantId,
);

export const createPractitioner = (input: PractitionerIntakeInput, csrfToken: string, tenantId = '') =>
  mutateJson<HQPractitioner>('/api/practitioners/', 'POST', input, csrfToken, tenantId);

export const verifyPractitioner = (
  id: string,
  input: PractitionerVerificationInput,
  csrfToken: string,
  tenantId = '',
) => mutateJson<HQPractitioner>(
  `/api/practitioners/${encodeURIComponent(id)}/verify/`,
  'POST',
  input,
  csrfToken,
  tenantId,
);

export const setPractitionerControlledAuthority = (
  id: string,
  input: { readonly action: 'GRANT' | 'REVOKE'; readonly reason: string; readonly evidence_reference?: string },
  csrfToken: string,
  tenantId = '',
) => mutateJson<HQPractitioner>(
  `/api/practitioners/${encodeURIComponent(id)}/controlled-authority/`,
  'POST',
  input,
  csrfToken,
  tenantId,
);

export interface TenantItem {
  readonly id: string;
  readonly name: string;
  readonly slug: string;
  readonly status: string;
  readonly country_code: string;
  readonly time_zone: string;
  readonly suspension_reason: string;
  readonly active_location_count: number;
  readonly active_organization_count: number;
  readonly active_patient_count: number;
  readonly active_practitioner_count: number;
  readonly active_user_count: number;
  readonly created_at: string;
}

export interface CustomerItem {
  readonly id: string;
  readonly customer_number: string;
  readonly legal_name: string;
  readonly trading_name: string;
  readonly customer_type: string;
  readonly registration_number: string;
  readonly tax_number: string;
  readonly contact_email: string;
  readonly contact_phone: string;
  readonly status: string;
  readonly risk_classification: string;
  readonly credit_status: string;
  readonly default_currency: string;
  readonly payment_terms: string;
  readonly controlled_medicine_eligible: boolean;
  readonly cold_chain_capable: boolean;
  readonly created_at: string;
}

export const loadCustomers = (signal?: AbortSignal) =>
  getCollection<CustomerItem>('/api/customers/customers/', signal);

export interface CreateCustomerInput {
  readonly customer_number: string;
  readonly legal_name: string;
  readonly trading_name?: string | undefined;
  readonly customer_type: string;
  readonly registration_number?: string | undefined;
  readonly tax_number?: string | undefined;
  readonly contact_email?: string | undefined;
  readonly contact_phone?: string | undefined;
  readonly risk_classification?: string | undefined;
  readonly controlled_medicine_eligible?: boolean | undefined;
  readonly cold_chain_capable?: boolean | undefined;
}

export const createCustomer = (
  input: CreateCustomerInput,
  csrfToken: string,
  tenantId = '',
): Promise<CustomerItem> =>
  mutateJson<CustomerItem>('/api/customers/customers/', 'POST', input, csrfToken, tenantId);

export const approveCustomer = (
  id: string,
  reason: string,
  csrfToken: string,
) => mutateJson<{ readonly status: string }>(
  `/api/customers/customers/${encodeURIComponent(id)}/approve/`,
  'POST',
  { reason },
  csrfToken,
);

export const beginCustomerReview = (
  id: string,
  reason: string,
  csrfToken: string,
) => mutateJson<{ readonly status: string }>(
  `/api/customers/customers/${encodeURIComponent(id)}/begin-review/`,
  'POST',
  { reason },
  csrfToken,
);

export const activateCustomer = (
  id: string,
  reason: string,
  csrfToken: string,
) => mutateJson<{ readonly status: string }>(
  `/api/customers/customers/${encodeURIComponent(id)}/activate/`,
  'POST',
  { reason },
  csrfToken,
);

export const suspendCustomer = (
  id: string,
  reason: string,
  csrfToken: string,
) => mutateJson<{ readonly status: string }>(
  `/api/customers/customers/${encodeURIComponent(id)}/suspend/`,
  'POST',
  { reason },
  csrfToken,
);

export const reactivateCustomer = (
  id: string,
  reason: string,
  csrfToken: string,
) => mutateJson<{ readonly status: string }>(
  `/api/customers/customers/${encodeURIComponent(id)}/reactivate/`,
  'POST',
  { reason },
  csrfToken,
);

/* ── till & cash custody control ───────────────────────────────────────────── */

export interface PosRegisterItem {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly device_id: string;
  readonly state: string;
  readonly expected_float: string;
  readonly currency: string;
  readonly last_synchronised_at: string | null;
}

export interface CashMovementItem {
  readonly id: string;
  readonly register_session_id: string;
  readonly register_code: string;
  readonly kind: string;
  readonly amount: string;
  readonly signed_amount: string;
  readonly affects_expected_cash: boolean;
  readonly currency: string;
  readonly reason_code: string;
  readonly description: string;
  readonly reference: string;
  readonly created_by_username: string;
  readonly approved_by_username: string;
  readonly approved_at: string | null;
  readonly created_at: string;
}

export interface CashDeclarationItem {
  readonly id: string;
  readonly register_session_id: string;
  readonly register_code: string;
  readonly kind: string;
  readonly declared_amount: string;
  readonly currency: string;
  readonly attempt: number;
  readonly declared_by_username: string;
  readonly confirmed_at: string | null;
  readonly is_confirmed: boolean;
  readonly reason: string;
}

export interface BusinessDayItem {
  readonly id: string;
  readonly business_date: string;
  readonly state: string;
  readonly opened_at: string;
  readonly closed_at: string | null;
  readonly reopen_reason: string;
}

export const loadPosRegisters = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<PosRegisterItem>('/api/pos/shift/registers/', tenantId, signal);

export interface CreatePosRegisterPayload {
  readonly code: string;
  readonly name: string;
  readonly branch_id: string;
  readonly expected_float?: string;
  readonly currency?: string;
}

export const createPosRegister = async (
  tenantId: string,
  csrfToken: string,
  payload: CreatePosRegisterPayload,
): Promise<PosRegisterItem> => {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Content-Type': 'application/json',
    'X-CSRFToken': csrfToken,
  };
  if (tenantId) headers['X-Tenant-ID'] = tenantId;
  const response = await fetch('/api/pos/shift/registers/', {
    method: 'POST',
    credentials: 'include',
    headers,
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as { detail?: string; code?: string[] } | null;
    const detailMsg = errorBody?.detail || (errorBody?.code ? errorBody.code.join(', ') : null);
    throw new Error(detailMsg ?? `Failed to configure register (HTTP ${response.status}).`);
  }
  return (await response.json()) as PosRegisterItem;
};

export interface PosDeviceHealthItem {
  readonly id: string;
  readonly device_id: string;
  readonly device_type: string;
  readonly status: 'OK' | 'WARNING' | 'ERROR' | 'OFFLINE';
  readonly printer_paper_level: string;
  readonly scanner_connected: boolean;
  readonly cash_drawer_open: boolean;
  readonly network_latency_ms: number;
  readonly battery_level_pct: number | null;
  readonly storage_used_pct: number;
  readonly last_heartbeat: string;
}

export const loadPosDeviceHealth = (signal?: AbortSignal) =>
  getCollection<PosDeviceHealthItem>('/api/pos/dispensing/devices/', signal);

export const loadCashMovements = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<CashMovementItem>('/api/pos/shift/cash-movements/', tenantId, signal);

export const loadCashDeclarations = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<CashDeclarationItem>('/api/pos/shift/cash-declarations/', tenantId, signal);

export const loadBusinessDays = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<BusinessDayItem>('/api/pos/shift/business-days/', tenantId, signal);

export const approveCashMovement = (
  movementId: string,
  csrfToken: string,
  tenantId: string,
) => mutateJson<CashMovementItem>(
  `/api/pos/shift/cash-movements/${encodeURIComponent(movementId)}/approve/`,
  'POST',
  {},
  csrfToken,
  tenantId,
);

/* ── pricing ───────────────────────────────────────────────────────────────── */

export interface CommercialPriceList {
  readonly id: string; readonly code: string; readonly name: string; readonly currency: string;
  readonly effective_from: string; readonly effective_to: string | null; readonly is_default: boolean; readonly status: string;
  readonly governance: { readonly state: string; readonly content_hash: string; readonly submission_id: string | null; readonly approved_by: string | null };
}
export interface CommercialPriceEntry {
  readonly id: string; readonly price_list: string; readonly sku: string; readonly sku_code: string; readonly sku_name: string;
  readonly unit_price: string; readonly minimum_quantity: string; readonly effective_from: string; readonly effective_to: string | null; readonly is_active: boolean;
}
export interface CommercialPriceOptions {
  readonly skus: readonly { readonly id: string; readonly sku_code: string; readonly display_name: string; readonly sales_unit: string; readonly status: string }[];
  readonly more_skus: boolean; readonly can_edit: boolean; readonly can_approve: boolean; readonly can_publish: boolean;
}
export const loadCommercialLists = (tenantId: string, signal?: AbortSignal) => getTenantCollection<CommercialPriceList>('/api/sales/price-lists/', tenantId, signal);
export const loadCommercialEntries = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<CommercialPriceEntry>('/api/sales/price-entries/', tenantId, query, { price_list: query.scope }, signal);
export const loadCommercialPriceOptions = (tenantId: string, signal?: AbortSignal) =>
  getTenantJson<CommercialPriceOptions>('/api/sales/price-lists/workspace-options/?include_skus=false', tenantId, signal);
export const saveCommercialList = (payload: unknown, tenantId: string, csrfToken: string) => mutateJson<CommercialPriceList>('/api/sales/price-lists/', 'POST', payload, csrfToken, tenantId);
export const saveCommercialEntry = (id: string, payload: unknown, tenantId: string, csrfToken: string) =>
  mutateJson<CommercialPriceEntry>(`/api/sales/price-entries/${id ? `${encodeURIComponent(id)}/` : ''}`, id ? 'PATCH' : 'POST', payload, csrfToken, tenantId);
export const commandCommercialList = (id: string, action: 'govern' | 'archive' | 'new-draft', payload: unknown, tenantId: string, csrfToken: string) =>
  mutateJson<CommercialPriceList>(`/api/sales/price-lists/${encodeURIComponent(id)}/${action}/`, 'POST', payload, csrfToken, tenantId);

export interface PriceBookSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly currency: string;
  readonly price_type: string;
  readonly scope_type: string;
  readonly priority: number;
  readonly tax_inclusive: boolean;
  readonly is_active: boolean;
  /** Null when the book is configured but has nothing a till could charge. */
  readonly live_version: number | null;
}

export interface PriceBookVersion {
  readonly id: string;
  readonly price_book_code: string;
  readonly version_number: number;
  readonly status: string;
  readonly is_published: boolean;
  readonly effective_from: string;
  readonly effective_to: string | null;
  readonly approved_at: string | null;
  readonly published_at: string | null;
  readonly entry_count: number;
  readonly prepared_by_current_user?: boolean;
}

export interface PriceBookEntry {
  readonly id: string;
  readonly sku_code: string;
  readonly sku_name?: string;
  readonly sales_unit?: string;
  readonly version_number: number;
  readonly unit_price: Money;
  readonly minimum_quantity: string;
  readonly maximum_quantity: string | null;
  readonly minimum_allowed_price: Money | null;
  readonly tax_inclusive: boolean;
}

export interface PriceBookWorkspaceAccess {
  readonly can_manage: boolean;
  readonly can_approve: boolean;
  readonly can_publish: boolean;
  readonly can_review_overrides: boolean;
  readonly branches: readonly { readonly id: string; readonly name: string; readonly code: string }[];
}

export interface PriceAssignment {
  readonly id: string;
  readonly price_book_code: string;
  readonly scope_type: string;
  readonly branch: string | null;
  readonly branch_code: string | null;
  readonly branch_name: string | null;
  readonly branch_group: string;
  readonly region: string;
  readonly customer_segment: string;
  readonly priority: number;
  readonly valid_from: string | null;
  readonly valid_to: string | null;
  readonly is_active: boolean;
}

export interface AppliedPriceSnapshot {
  readonly id: string;
  readonly line_reference: string;
  readonly line_type: string;
  readonly sku_code: string;
  readonly quantity: string;
  readonly currency: string;
  readonly unit_price: Money;
  readonly line_total: Money;
  readonly discount_amount: Money;
  readonly tax_amount: Money;
  readonly source: string;
  readonly source_reference: string;
  readonly resolution_trace: readonly string[];
  readonly context_hash: string;
  readonly resolved_at: string;
}

export interface ManualPriceOverride {
  readonly id: string;
  readonly sku_code: string;
  readonly transaction_reference: string;
  readonly resolved_price: Money;
  readonly override_price: Money;
  readonly difference: string;
  readonly reason_code: string;
  readonly reason: string;
  readonly status: string;
  readonly requested_by_username: string;
  readonly approved_by_username: string;
  readonly approved_at: string | null;
  readonly expires_at: string | null;
  readonly created_at: string;
}

export interface PriceLock {
  readonly id: string;
  readonly basket_reference: string;
  readonly line_reference: string;
  readonly sku_code: string;
  readonly locked_unit_price: Money;
  readonly quantity: string;
  readonly currency: string;
  readonly source: string;
  readonly locked_at: string;
  readonly expires_at: string;
  readonly status: string;
  readonly is_live: boolean;
  readonly invalidation_reason: string;
}

export interface PriceResolutionResult {
  readonly unit_price: Money;
  readonly currency: string;
  readonly source: string;
  readonly source_reference: string;
  readonly tax_inclusive: boolean;
  readonly explanation: string;
  readonly considered: readonly string[];
  readonly context_hash: string;
}

export interface PriceDraftResult {
  readonly status: 'DRAFT';
  readonly sku_code: string;
  readonly unit_price: Money;
  readonly minimum_allowed_price: Money | null;
  readonly tax_inclusive: boolean;
  readonly price_book: string;
  readonly version_id: string;
  readonly version_number: number;
  readonly created: boolean;
}

export const loadPriceBooks = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<PriceBookSummary>('/api/pricing/books/', tenantId, signal);

export const loadPriceBookWorkspaceAccess = (tenantId: string, signal?: AbortSignal) =>
  getTenantJson<PriceBookWorkspaceAccess>('/api/pricing/books/workspace/', tenantId, signal);

export const loadPriceBookVersions = (bookId = '', tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<PriceBookVersion>(
    bookId ? `/api/pricing/versions/?price_book=${encodeURIComponent(bookId)}` : '/api/pricing/versions/',
    tenantId,
    signal,
  );

export const WORKSPACE_PAGE_SIZE = 8;

export interface WorkspacePageQuery {
  readonly page: number;
  readonly search: string;
  readonly scope: string;
}

export interface WorkspacePage<Row> {
  readonly rows: readonly Row[];
  readonly count: number;
}

async function loadWorkspacePage<Row>(
  path: string, tenantId: string, query: WorkspacePageQuery, filters: Record<string, string>, signal?: AbortSignal,
): Promise<WorkspacePage<Row>> {
  const params = new URLSearchParams({
    ...filters, page: String(query.page), page_size: String(WORKSPACE_PAGE_SIZE), search: query.search,
  });
  const response = await getTenantJson<Paginated<Row> | readonly Row[]>(`${path}?${params}`, tenantId, signal);
  if (!('count' in response) && Array.isArray(response)) {
    const start = (query.page - 1) * WORKSPACE_PAGE_SIZE;
    return { rows: response.slice(start, start + WORKSPACE_PAGE_SIZE), count: response.length };
  }
  const rows = collectionRows(response);
  return { rows, count: 'count' in response ? response.count ?? rows.length : rows.length };
}

export const clinicalPageLoader = <Row>(dataset: string) =>
  (tenantId: string, query: WorkspacePageQuery, signal: AbortSignal) =>
    loadWorkspacePage<Row>(`/api/hq/clinical/${encodeURIComponent(dataset)}/`, tenantId, query,
      query.scope ? { patient: query.scope } : {}, signal);

export const loadPriceBookEntries = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<PriceBookEntry>('/api/pricing/entries/', tenantId, query, { version: query.scope }, signal);

export const loadPriceAssignments = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<PriceAssignment>('/api/pricing/assignments/', tenantId, query, {}, signal);

export const loadAppliedPrices = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<AppliedPriceSnapshot>('/api/pricing/applied/', tenantId, query, {}, signal);

export const loadPriceOverrides = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<ManualPriceOverride>('/api/pricing/overrides/', tenantId, query, {}, signal);

export const loadPriceLocks = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<PriceLock>('/api/pricing/locks/', tenantId, query, {}, signal);

export const loadTenantSkus = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQSku>('/api/medicines/skus/?page_size=100', tenantId, signal);

export const searchTenantSkus = (tenantId: string, search: string, signal?: AbortSignal) =>
  getTenantCollection<HQSku>(`/api/medicines/skus/?page_size=100&search=${encodeURIComponent(search)}`, tenantId, signal);

export const loadPricingSkuChoices = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQSku>('/api/medicines/skus/', tenantId, query, { priceable: query.scope }, signal);

export const loadCatalogueSkuPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQSku>('/api/medicines/skus/', tenantId, query, { status: query.scope }, signal);

export const loadCatalogueSubstancePage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<ActiveSubstanceSummary>('/api/medicines/substances/', tenantId, query, {}, signal);

export const loadCatalogueClinicalPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<ClinicalProductSummary>('/api/medicines/clinical-products/', tenantId, query, {}, signal);

export const loadCatalogueManufacturedPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<ManufacturedProductSummary>('/api/medicines/manufactured-products/', tenantId, query, {}, signal);

export const loadCatalogueManufacturerPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<ManufacturerSummary>('/api/medicines/manufacturers/', tenantId, query, {}, signal);

export const saveTenantPriceDraft = (
  payload: {
    readonly sku_code: string;
    readonly unit_price: Money;
    readonly minimum_allowed_price: Money | null;
    readonly tax_inclusive: boolean;
  },
  tenantId: string,
  csrfToken: string,
) => mutateJson<PriceDraftResult>(
  '/api/pricing/prices/set-price/',
  'POST',
  payload,
  csrfToken,
  tenantId,
);

export const importTenantPriceDraft = (
  rows: readonly {
    readonly sku_code: string;
    readonly unit_price: Money;
    readonly minimum_allowed_price: Money | null;
    readonly tax_inclusive: boolean | string;
  }[],
  tenantId: string,
  csrfToken: string,
  dryRun: boolean,
) => mutateJson<PriceDraftBulkImportResult>(
  '/api/pricing/prices/import-draft/',
  'POST',
  { dry_run: dryRun, rows },
  csrfToken,
  tenantId,
);

export const transitionPriceBookVersion = (
  versionId: string,
  action: 'approve' | 'publish' | 'submit',
  csrfToken: string,
  tenantId = '',
) => mutateJson<PriceBookVersion>(
  `/api/pricing/versions/${encodeURIComponent(versionId)}/${action}/`,
  'POST',
  {},
  csrfToken,
  tenantId,
);

export const decidePriceOverride = (
  overrideId: string,
  decision: 'approve' | 'reject',
  csrfToken: string,
  reason = '',
  tenantId = '',
) => mutateJson<ManualPriceOverride>(
  `/api/pricing/overrides/${encodeURIComponent(overrideId)}/${decision}/`,
  'POST',
  decision === 'reject' ? { reason } : {},
  csrfToken,
  tenantId,
);

export async function resolvePrice(
  params: {
    readonly branch?: string;
    readonly sku?: string;
    readonly quantity?: string;
    readonly service_date?: string;
    readonly currency?: string;
  },
  signal?: AbortSignal,
  tenantId = '',
): Promise<PriceResolutionResult> {
  const searchParams = new URLSearchParams();
  if (params.branch) searchParams.set('branch', params.branch);
  if (params.sku) searchParams.set('sku', params.sku);
  if (params.quantity) searchParams.set('quantity', params.quantity);
  if (params.service_date) searchParams.set('service_date', params.service_date);
  if (params.currency) searchParams.set('currency', params.currency);

  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
  };
  if (signal) request.signal = signal;

  const response = await fetch(`/api/pricing/prices/resolve/?${searchParams.toString()}`, request);
  if (!response.ok) {
    const errorJson = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new HQApiError(response.status, errorJson.detail || `Price resolution failed with status ${response.status}.`);
  }
  return (await response.json()) as PriceResolutionResult;
}

/* ── identity & access control ─────────────────────────────────────────────── */

export interface RoleDetail {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly capabilities: readonly string[];
  readonly is_active: boolean;
  readonly is_system: boolean;
  readonly user_count: number;
}

export interface UserDetail {
  readonly id: string;
  readonly username: string;
  readonly email: string;
  readonly first_name: string;
  readonly last_name: string;
  readonly is_active: boolean;
  readonly account_status: 'ACTIVE' | 'SUSPENDED' | 'DISABLED' | string;
  readonly category: string;
  readonly is_platform_admin: boolean;
  readonly is_superuser: boolean;
  readonly must_change_password: boolean;
  readonly professional_staff_id: string;
  readonly assigned_roles: readonly { readonly id: string; readonly code: string; readonly name: string }[];
  readonly effective_capabilities: readonly string[];
  readonly date_joined: string;
  readonly last_login: string | null;
  readonly temporary_password?: string;
}

export interface UserRoleGrant {
  readonly id: string;
  readonly user: string;
  readonly user_username: string;
  readonly role: string;
  readonly role_code: string;
  readonly role_name: string;
  readonly is_active: boolean;
  readonly created_at: string;
}

export interface ServiceAccountItem {
  readonly id: string;
  readonly code: string;
  readonly display_name: string;
  readonly capabilities: readonly string[];
  readonly is_active: boolean;
  readonly credential_fingerprint: string;
  readonly created_at: string;
}

export interface CapabilityCatalogue {
  readonly capabilities: readonly string[];
  readonly groups: readonly {
    readonly label: string;
    readonly capabilities: readonly string[];
  }[];
}

export interface CapabilityMatrixData {
  readonly tenant_id: string;
  readonly catalogue?: CapabilityCatalogue;
  readonly roles: readonly {
    readonly id: string;
    readonly code: string;
    readonly name: string;
    readonly capabilities: readonly string[];
    readonly is_system: boolean;
    readonly assigned_users_count: number;
  }[];
  readonly users: readonly {
    readonly id: string;
    readonly username: string;
    readonly email: string;
    readonly is_platform_admin: boolean;
    readonly is_superuser: boolean;
    readonly assigned_roles: readonly string[];
    readonly effective_capabilities: readonly string[];
  }[];
  readonly service_accounts: readonly {
    readonly id: string;
    readonly code: string;
    readonly display_name: string;
    readonly capabilities: readonly string[];
    readonly fingerprint: string;
  }[];
}

export interface UserDirectoryPage {
  readonly count: number;
  readonly next: string | null;
  readonly previous: string | null;
  readonly results: readonly UserDetail[];
}

export interface UserDirectoryFilters {
  readonly search?: string;
  readonly category?: string;
  readonly page?: number;
  readonly pageSize?: number;
}

export const loadRolesDetail = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<RoleDetail>('/api/identity/roles-detail/', tenantId, signal);

export const loadUsers = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<UserDetail>('/api/identity/users/?page_size=100', tenantId, signal);

export async function loadUserDirectory(
  tenantId: string,
  filters: UserDirectoryFilters = {},
  signal?: AbortSignal,
): Promise<UserDirectoryPage> {
  const parameters = new URLSearchParams();
  parameters.set('page_size', String(filters.pageSize ?? 20));
  parameters.set('page', String(filters.page ?? 1));
  if (filters.search?.trim()) parameters.set('search', filters.search.trim());
  if (filters.category?.trim()) parameters.set('category', filters.category.trim());
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
  };
  if (signal) request.signal = signal;
  const response = await fetch(`/api/identity/users/?${parameters.toString()}`, request);
  if (!response.ok) {
    throw new HQApiError(response.status, `User directory failed with ${response.status}.`);
  }
  const body = await response.json();
  if (Array.isArray(body)) {
    return { count: body.length, next: null, previous: null, results: body as UserDetail[] };
  }
  return body as UserDirectoryPage;
}

export async function createTenantUser(
  tenantId: string,
  csrfToken: string,
  payload: {
    readonly username: string;
    readonly email?: string;
    readonly first_name?: string;
    readonly last_name?: string;
    readonly password?: string;
    readonly professional_staff_id?: string;
    readonly role_ids?: readonly string[];
    readonly must_change_password?: boolean;
  },
): Promise<UserDetail> {
  return mutateJson<UserDetail>('/api/identity/users/', 'POST', payload, csrfToken, tenantId);
}

export async function setUserAccountStatus(
  tenantId: string,
  userId: string,
  action: 'activate' | 'suspend' | 'disable',
  csrfToken: string,
): Promise<UserDetail> {
  return mutateJson<UserDetail>(
    `/api/identity/users/${userId}/${action}/`,
    'POST',
    {},
    csrfToken,
    tenantId,
  );
}

export async function resetUserPassword(
  tenantId: string,
  userId: string,
  csrfToken: string,
  password?: string,
): Promise<UserDetail> {
  return mutateJson<UserDetail>(
    `/api/identity/users/${userId}/reset-password/`,
    'POST',
    password ? { password } : {},
    csrfToken,
    tenantId,
  );
}

export async function setUserRoles(
  tenantId: string,
  userId: string,
  roleIds: readonly string[],
  csrfToken: string,
): Promise<UserDetail> {
  return mutateJson<UserDetail>(
    `/api/identity/users/${userId}/set-roles/`,
    'POST',
    { role_ids: roleIds },
    csrfToken,
    tenantId,
  );
}

export async function createTenantRole(
  tenantId: string,
  csrfToken: string,
  payload: {
    readonly code: string;
    readonly name: string;
    readonly capabilities?: readonly string[];
    readonly is_active?: boolean;
  },
): Promise<RoleDetail> {
  return mutateJson<RoleDetail>('/api/identity/roles-detail/', 'POST', payload, csrfToken, tenantId);
}

export async function updateRolePermissions(
  tenantId: string,
  roleId: string,
  csrfToken: string,
  payload: {
    readonly name?: string;
    readonly capabilities?: readonly string[];
    readonly is_active?: boolean;
  },
): Promise<RoleDetail> {
  return mutateJson<RoleDetail>(
    `/api/identity/roles-detail/${roleId}/`,
    'PATCH',
    payload,
    csrfToken,
    tenantId,
  );
}

export const loadUserRoles = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<UserRoleGrant>('/api/identity/user-roles/', tenantId, signal);

export const loadServiceAccounts = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<ServiceAccountItem>('/api/identity/service-accounts/', tenantId, signal);

export async function loadCapabilityMatrix(
  tenantId: string,
  signal?: AbortSignal,
): Promise<CapabilityMatrixData> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
  };
  if (signal) request.signal = signal;

  const response = await fetch('/api/identity/matrix/', request);
  if (!response.ok) {
    throw new HQApiError(response.status, `Capability matrix request failed with ${response.status}.`);
  }
  return (await response.json()) as CapabilityMatrixData;
}

/* ── enterprise reporting ──────────────────────────────────────────────────── */

export type ReportExportFormat = 'pdf' | 'csv' | 'json' | 'xlsx';
export type ReportGranularity = 'HOURLY' | 'DAILY' | 'WEEKLY' | 'MONTHLY' | 'YEARLY';

export interface ReportAvailability {
  readonly id: string;
  readonly available: boolean;
  readonly period_filter: boolean;
  readonly availability_note: string;
}

export async function loadReportAvailability(tenantId: string, signal?: AbortSignal): Promise<readonly ReportAvailability[]> {
  const response = await fetch('/api/hq/reports/', {
    credentials: 'include', headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
    ...(signal ? { signal } : {}),
  });
  if (!response.ok) throw new HQApiError(response.status, 'Report availability could not be verified.');
  const result = await response.json() as { categories: { reports: ReportAvailability[] }[] };
  return result.categories.flatMap((category) => category.reports);
}

export interface ReportDownloadReceipt {
  readonly receiptId: string;
  readonly validationCode: string;
  readonly checksumSha256: string;
  readonly validationUrl: string;
  readonly filename: string;
}

function terminalFingerprint(): { terminalId: string; terminalLabel: string } {
  const existing = window.sessionStorage.getItem('tibatrace.hq.terminal_id');
  const terminalId = existing || (() => {
    const id = (globalThis.crypto?.randomUUID?.() || `hq-${Date.now()}`).slice(0, 36);
    window.sessionStorage.setItem('tibatrace.hq.terminal_id', id);
    return id;
  })();
  return {
    terminalId,
    terminalLabel: `HQ Web · ${window.location.host}`,
  };
}

export interface ReportFilterOptions {
  readonly fromIso?: string;
  readonly toIso?: string;
  readonly granularity?: ReportGranularity;
}

export async function downloadEnterpriseReport(
  reportId: string,
  format: ReportExportFormat,
  csrfToken: string,
  tenantId = '',
  filterOptions?: ReportFilterOptions,
): Promise<ReportDownloadReceipt> {
  const terminal = terminalFingerprint();
  const queryParams = new URLSearchParams();
  if (filterOptions?.fromIso) queryParams.set('from_iso', filterOptions.fromIso);
  if (filterOptions?.toIso) queryParams.set('to_iso', filterOptions.toIso);
  if (filterOptions?.granularity) queryParams.set('granularity', filterOptions.granularity);
  const queryString = queryParams.toString() ? `?${queryParams.toString()}` : '';

  const response = await fetch(`/api/hq/reports/${encodeURIComponent(reportId)}/download/${queryString}`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: '*/*',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
      'X-Terminal-ID': terminal.terminalId,
      'X-Terminal-Label': terminal.terminalLabel,
      ...tenantHeaders(tenantId),
    },
    body: JSON.stringify({
      format,
      terminal_id: terminal.terminalId,
      terminal_label: terminal.terminalLabel,
      start_date_time: filterOptions?.fromIso || null,
      end_date_time: filterOptions?.toIso || null,
      granularity: filterOptions?.granularity || null,
    }),
  });
  if (!response.ok) {
    const errorJson = (await response.json().catch(() => ({}))) as { detail?: string };
    throw new HQApiError(response.status, errorJson.detail || `Report download failed with ${response.status}.`);
  }
  const blob = await response.blob();
  const disposition = response.headers.get('Content-Disposition') || '';
  const matched = /filename="([^"]+)"/i.exec(disposition);
  const filename = matched?.[1] || `${reportId}.${format === 'xlsx' ? 'csv' : format}`;
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  URL.revokeObjectURL(objectUrl);
  return {
    receiptId: response.headers.get('X-Report-Receipt-Id') || '',
    validationCode: response.headers.get('X-Report-Validation-Code') || '',
    checksumSha256: response.headers.get('X-Report-Checksum-SHA256') || '',
    validationUrl: response.headers.get('X-Report-Validation-Url') || '',
    filename,
  };
}

export async function validateReportReceipt(
  receiptId: string,
  tenantId = '',
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders(tenantId) },
  };
  if (signal) request.signal = signal;
  const response = await fetch(`/api/hq/reports/validate/${encodeURIComponent(receiptId)}/`, request);
  if (!response.ok) {
    throw new HQApiError(response.status, `Report validation failed with ${response.status}.`);
  }
  return (await response.json()) as Record<string, unknown>;
}

/* ── product master ────────────────────────────────────────────────────────────

   The catalogue layers, each a governed record in its own right: a substance is
   the ingredient, a clinical product is what was prescribed, a manufactured
   product is the brand, and a SKU is the pack that crosses the counter.

   Fields here mirror the serialisers exactly. Anything absent from the response
   is absent from the type, so a section cannot render a field the server never
   sends.
   ────────────────────────────────────────────────────────────────────────────── */

export interface ActiveSubstanceSummary {
  readonly id: string;
  readonly code: string;
  readonly canonical_name: string;
  readonly display_name: string;
  readonly substance_type: string;
  readonly controlled_classification: string;
  readonly status: string;
  /** Reference data shared across tenants rather than owned by one. */
  readonly is_global: boolean;
}

export interface ClinicalProductSummary {
  readonly id: string;
  readonly code: string;
  readonly canonical_name: string;
  readonly dose_form_name: string;
  readonly prescription_classification: string;
  readonly controlled_classification: string;
  readonly antimicrobial_classification: string;
  readonly paediatric_suitable: boolean;
  readonly status: string;
  readonly ingredients: readonly {
    readonly id: string;
    readonly active_substance_name: string;
    readonly numerator_value: string;
    readonly numerator_unit: string;
    readonly role: string;
  }[];
}

export interface ManufacturedProductSummary {
  readonly id: string;
  readonly code: string;
  readonly brand_name: string;
  readonly clinical_product_name: string;
  readonly manufacturer_name: string;
  readonly market_authorisation_number: string;
  readonly licence_status: string;
  readonly status: string;
}

export interface ManufacturerSummary {
  readonly id: string;
  readonly code: string;
  readonly legal_name: string;
  readonly trading_name: string;
  readonly country: string;
  readonly regulator_identifier: string;
  readonly is_active: boolean;
}

export interface CatalogueIntakeOptions {
  readonly dose_forms: readonly { readonly id: string; readonly code: string; readonly name: string }[];
  readonly substances: readonly ActiveSubstanceSummary[];
  readonly manufacturers: readonly ManufacturerSummary[];
  readonly packages: readonly { readonly id: string; readonly code: string; readonly description: string; readonly unit_of_measure: string }[];
}

export interface CatalogueIntakeInput {
  readonly clinical_code: string;
  readonly canonical_name: string;
  readonly dose_form_id: string;
  readonly active_substance_id: string;
  readonly strength_value: string;
  readonly strength_unit: string;
  readonly manufactured_code: string;
  readonly brand_name: string;
  readonly manufacturer_id: string | null;
  readonly market_authorisation_number: string;
  readonly sku_code: string;
  readonly display_name: string;
  readonly package_definition_id: string;
  readonly default_barcode: string;
  readonly tax_category: string;
  readonly opening_item_id?: string;
  readonly opening_expected_updated_at?: string;
}

export interface GovernmentCatalogueMedicine {
  readonly id: string;
  readonly code: string;
  readonly generic_name: string;
  readonly active_component_code: string;
  readonly brand_name: string;
  readonly dosage_form: string;
  readonly strength: string;
  readonly route: string;
  readonly licence_identifier: string;
  readonly manufacturer_name: string;
  readonly keml_status: string;
  readonly level_of_use: string;
  readonly status: string;
  readonly catalogue_standard: string;
  readonly source_updated_at: string;
  readonly selected: boolean;
  readonly selection_status: string;
  readonly tenant_code: string;
}

export interface GovernmentCatalogueFilters {
  readonly exactCode?: string;
  readonly kemlStatus?: string;
  readonly levelOfUse?: string;
  readonly page?: number;
  readonly pageSize?: number;
  readonly query?: string;
  readonly selectedOnly?: boolean;
  readonly tenantId?: string;
}

export interface GovernmentCataloguePage {
  readonly available_keml_statuses: readonly string[];
  readonly available_levels_of_use: readonly string[];
  readonly catalogue_count: number;
  readonly count: number;
  readonly page: number;
  readonly page_size: number;
  readonly pages: number;
  readonly results: readonly GovernmentCatalogueMedicine[];
  readonly selected_count: number;
  readonly source: string;
  readonly source_version: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly can_manage: boolean;
}

/** A source-row error returned by a preview-first CSV import. */
export interface BulkImportIssue {
  readonly row: number;
  readonly field: string;
  readonly value: string;
  readonly message: string;
}

export interface CatalogueBulkSelectionResult {
  readonly dry_run: boolean;
  readonly received: number;
  readonly valid: boolean;
  readonly ready_to_select: number;
  readonly already_selected: number;
  readonly selected: number;
  readonly errors: readonly BulkImportIssue[];
}

export interface PriceDraftBulkImportResult {
  readonly dry_run: boolean;
  readonly received: number;
  readonly valid: boolean;
  readonly ready_to_create: number;
  readonly ready_to_update: number;
  readonly saved: number;
  readonly price_book: string;
  readonly version_id: string | null;
  readonly version_number: number | null;
  readonly errors: readonly BulkImportIssue[];
}

export const loadActiveSubstances = (signal?: AbortSignal) =>
  getCollection<ActiveSubstanceSummary>('/api/medicines/substances/', signal);

export const loadClinicalProducts = (signal?: AbortSignal) =>
  getCollection<ClinicalProductSummary>('/api/medicines/clinical-products/', signal);

export const loadManufacturedProducts = (signal?: AbortSignal) =>
  getCollection<ManufacturedProductSummary>(
    '/api/medicines/manufactured-products/',
    signal,
  );

export const loadManufacturers = (signal?: AbortSignal) =>
  getCollection<ManufacturerSummary>('/api/medicines/manufacturers/', signal);

export async function loadCatalogueIntakeOptions(tenantId: string, signal?: AbortSignal): Promise<CatalogueIntakeOptions> {
  const [doseForms, substances, manufacturers, packages] = await Promise.all([
    getTenantCollection<{ id: string; code: string; name: string; is_active: boolean }>('/api/medicines/dose-forms/', tenantId, signal),
    getTenantCollection<ActiveSubstanceSummary>('/api/medicines/substances/', tenantId, signal),
    getTenantCollection<ManufacturerSummary>('/api/medicines/manufacturers/', tenantId, signal),
    getTenantCollection<{ id: string; code: string; description: string; unit_of_measure: string; is_active: boolean }>('/api/medicines/packages/', tenantId, signal),
  ]);
  return {
    dose_forms: doseForms.filter((item) => item.is_active),
    substances: substances.filter((item) => item.status === 'ACTIVE'),
    manufacturers: manufacturers.filter((item) => item.is_active),
    packages: packages.filter((item) => item.is_active),
  };
}

export const createCatalogueSku = (input: CatalogueIntakeInput, tenantId: string, csrfToken: string) =>
  mutateJson<HQSku>('/api/medicines/skus/intake/', 'POST', input, csrfToken, tenantId);

export async function loadGovernmentCatalogue(
  filters: GovernmentCatalogueFilters = {},
  signal?: AbortSignal,
): Promise<GovernmentCataloguePage> {
  const parameters = new URLSearchParams();
  if (filters.exactCode?.trim()) parameters.set('exact_code', filters.exactCode.trim());
  if (filters.query?.trim()) parameters.set('q', filters.query.trim());
  if (filters.kemlStatus) parameters.set('keml_status', filters.kemlStatus);
  if (filters.levelOfUse) parameters.set('level_of_use', filters.levelOfUse);
  if (filters.selectedOnly) parameters.set('selected_only', 'true');
  if (filters.page) parameters.set('page', String(filters.page));
  if (filters.pageSize) parameters.set('page_size', String(filters.pageSize));

  const request: RequestInit = {
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      ...tenantHeaders(filters.tenantId),
    },
  };
  if (signal) request.signal = signal;
  const query = parameters.toString();
  const path = `/api/medicines/government-catalogue/${query ? `?${query}` : ''}`;
  const response = await fetch(path, request);
  if (!response.ok) {
    throw new HQApiError(response.status, `Government catalogue request failed with ${response.status}.`);
  }
  return (await response.json()) as GovernmentCataloguePage;
}

export async function updateGovernmentCatalogueSelection(
  medicineId: string,
  selected: boolean,
  tenantId: string,
  csrfToken: string,
): Promise<{ readonly selected: boolean }> {
  const response = await fetch(
    `/api/medicines/government-catalogue/${encodeURIComponent(medicineId)}/selection/`,
    {
      credentials: 'include',
      headers: {
        Accept: 'application/json',
        'X-CSRFToken': csrfToken,
        'X-Tenant-ID': tenantId,
      },
      method: selected ? 'POST' : 'DELETE',
    },
  );
  if (!response.ok) {
    const body = await response.json().catch(() => null) as unknown;
    throw new HQApiError(
      response.status,
      apiErrorMessage(body) ?? `Catalogue selection failed with ${response.status}.`,
    );
  }
  return (await response.json()) as { readonly selected: boolean };
}

export const importGovernmentCatalogueSelection = (
  rows: readonly { readonly master_catalogue_code: string }[],
  tenantId: string,
  csrfToken: string,
  dryRun: boolean,
) => mutateJson<CatalogueBulkSelectionResult>(
  '/api/medicines/government-catalogue/bulk-selection/',
  'POST',
  { dry_run: dryRun, rows },
  csrfToken,
  tenantId,
);

/* ── system health ─────────────────────────────────────────────────────────── */

export type SystemHealth = 'checking' | 'live' | 'degraded' | 'unreachable';

export interface EndpointHeartbeat {
  readonly checkedAt: string;
  readonly endpoint: string;
  readonly latencyMs: number;
  readonly status: 'ONLINE' | 'DEGRADED' | 'OFFLINE';
  readonly statusCode: number | null;
}

export async function probeEndpointHeartbeat(
  endpoint: string,
  signal?: AbortSignal,
): Promise<EndpointHeartbeat> {
  const startedAt = Date.now();
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json', ...tenantHeaders() },
  };
  if (signal) request.signal = signal;

  try {
    const response = await fetch(endpoint, request);
    return {
      checkedAt: new Date().toISOString(),
      endpoint,
      latencyMs: Math.max(Date.now() - startedAt, 0),
      status: response.ok ? 'ONLINE' : 'DEGRADED',
      statusCode: response.status,
    };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      checkedAt: new Date().toISOString(),
      endpoint,
      latencyMs: Math.max(Date.now() - startedAt, 0),
      status: 'OFFLINE',
      statusCode: null,
    };
  }
}

/**
 * Ask the backend whether it is well.
 *
 * The topbar indicator used to be the literal text "System live" beside a green
 * dot, linking to the raw health JSON. Nothing checked anything, so it read
 * "System live" whatever the state of the system -- the same shape of claim as
 * a screening banner that says PASSED without a screening.
 */
export async function loadSystemHealth(signal?: AbortSignal): Promise<SystemHealth> {
  const request: RequestInit = { credentials: 'include', headers: { Accept: 'application/json' } };
  if (signal) request.signal = signal;
  let response: Response;
  try {
    response = await fetch('/api/health/', request);
  } catch {
    // Nothing answered. Aborted requests land here too; the caller discards
    // those because it only applies a result while still mounted.
    return 'unreachable';
  }

  if (!response.ok) return 'degraded';

  try {
    const body = (await response.json()) as { status?: string };
    // Anything other than an explicit ok is degraded. Absence of a reported
    // problem is not the same as a reported healthy state.
    return body.status === 'ok' ? 'live' : 'degraded';
  } catch {
    // It answered, and the answer was not readable. That is a sick backend, not
    // an absent one -- reporting "unreachable" would send somebody to check the
    // network instead of the server.
    return 'degraded';
  }
}

/* ── POS installers ───────────────────────────────────────────────────────── */

export interface PosRelease {
  readonly id: string;
  readonly platform: 'ANDROID' | 'WINDOWS';
  readonly version: string;
  readonly build_number: number;
  readonly size_bytes: number;
  /** Published so an operator can verify the download before installing. */
  readonly sha256: string;
  readonly release_notes: string;
  readonly minimum_os: string;
  readonly minimum_supported_build: number;
  readonly operations_impact: string;
  readonly published_at: string | null;
  readonly download_filename: string;
}

export interface PosReleaseCatalogue {
  /** False when object storage is not configured; links are disabled, not broken. */
  readonly downloads_available: boolean;
  readonly url_ttl_seconds: number;
  readonly storage_backend: 'local' | 's3';
  readonly releases: readonly PosRelease[];
}

export async function loadPosReleases(signal?: AbortSignal): Promise<PosReleaseCatalogue> {
  const request: RequestInit = { credentials: 'include', headers: { Accept: 'application/json' } };
  if (signal) request.signal = signal;
  const response = await fetch('/api/hq/pos-releases/', request);
  if (!response.ok) {
    throw new HQApiError(response.status, `POS release list failed with ${response.status}.`);
  }
  return (await response.json()) as PosReleaseCatalogue;
}

export interface PosDownloadGrant {
  readonly url: string;
  readonly filename: string;
  readonly expires_in_seconds: number;
  readonly sha256: string;
  readonly size_bytes: number;
}

/**
 * Ask for a short-lived signed URL for one installer.
 *
 * The server returns the URL rather than redirecting, so the checksum can be
 * shown beside the link and the operator can verify what they downloaded.
 */
export async function requestPosDownload(
  releaseId: string,
  csrfToken: string,
): Promise<PosDownloadGrant> {
  const response = await fetch(`/api/hq/pos-releases/${encodeURIComponent(releaseId)}/download/`, {
    method: 'POST',
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-CSRFToken': csrfToken },
  });
  if (!response.ok) {
    const detail = await response.json().catch(() => ({}));
    throw new HQApiError(
      response.status,
      (detail as { detail?: string }).detail ?? `Download request failed with ${response.status}.`,
    );
  }
  return (await response.json()) as PosDownloadGrant;
}

/* ── shift and cash control ────────────────────────────────────────────────── */

export interface RegisterSessionSummary {
  readonly id: string;
  readonly register_code: string;
  readonly business_date: string;
  readonly state: string;
  readonly opened_at: string;
  readonly opened_by_username: string;
  readonly closed_at: string | null;
  readonly forced_closure: boolean;
  readonly forced_closure_reason: string;
  /** The report is the authority on closure, not the session's own state. */
  readonly has_final_report: boolean;
  readonly served_customer_count?: number;
}

export interface ShiftReportSummary {
  readonly id: string;
  readonly report_number: string;
  readonly report_type: 'X' | 'Z';
  readonly register_code: string;
  readonly business_date: string;
  readonly generated_at: string;
  readonly generated_by_username: string;
  readonly closure_type: string;
  readonly closure_reason: string;
  readonly reprint_count: number;
  readonly cash_exception_review: CashExceptionReview | null;
  /** The frozen figures as counted and signed. Rendered, never recomputed. */
  readonly snapshot: ShiftReportSnapshot;
}

export interface CashExceptionReview {
  readonly id: string;
  readonly report_number: string;
  readonly status: 'UNDER_REVIEW' | 'RESOLVED';
  readonly opened_by_username: string;
  readonly opened_at: string;
  readonly opening_note: string;
  readonly resolved_by_username: string;
  readonly resolved_at: string | null;
  readonly resolution_note: string;
}

export interface ShiftReportSnapshot {
  readonly cash?: {
    readonly opening?: Money;
    readonly cash_sales?: Money;
    readonly cash_in?: Money;
    readonly cash_out?: Money;
    readonly cash_refunds?: Money;
    readonly expected_closing?: Money;
  };
  readonly variance?: {
    readonly declared?: Money;
    readonly expected?: Money;
    readonly difference?: Money;
    readonly classification?: string;
    readonly requires_explanation?: boolean;
  } | null;
  readonly served_customers?: number;
}

/** Registers currently trading. Checked at close of business. */
export const loadOpenRegisterSessions = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<RegisterSessionSummary>('/api/pos/shift/sessions/open/', tenantId, signal);

/** Sessions in a closing state without an authoritative final Z report. */
export const loadUnclosedRegisterSessions = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<RegisterSessionSummary>('/api/pos/shift/sessions/unclosed/', tenantId, signal);

/** Z reports whose counted cash did not match expected. */
export const loadCashVariances = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<ShiftReportSummary>('/api/pos/shift/reports/variances/', tenantId, signal);

/** Closures performed by somebody other than the accountable operator. */
export const loadForcedClosures = (tenantId = '', signal?: AbortSignal) =>
  getTenantCollection<ShiftReportSummary>('/api/pos/shift/reports/forced-closures/', tenantId, signal);

export const startCashExceptionReview = (
  reportId: string,
  note: string,
  csrfToken: string,
  tenantId: string,
) => mutateJson<CashExceptionReview>(
  `/api/pos/shift/reports/${encodeURIComponent(reportId)}/start-cash-review/`,
  'POST',
  { note },
  csrfToken,
  tenantId,
);

export const resolveCashExceptionReview = (
  reportId: string,
  note: string,
  csrfToken: string,
  tenantId: string,
) => mutateJson<CashExceptionReview>(
  `/api/pos/shift/reports/${encodeURIComponent(reportId)}/resolve-cash-review/`,
  'POST',
  { note },
  csrfToken,
  tenantId,
);

/* ── display helpers ───────────────────────────────────────────────────────── */

/**
 * Format a decimal string for display without going through a JS number.
 *
 * Prefer the shared helper so HQ, Windows POS and Android POS render the same
 * two-place amounts. Local re-export keeps existing HQ imports stable.
 */
export { formatMoney } from '@dawatrace/shared/money.js';

/**
 * Whether a variance needs somebody to explain it.
 *
 * Read from the report's own snapshot rather than recomputed from declared and
 * expected: the snapshot is what was signed, and a UI that recalculates can
 * disagree with the paper the operator is holding.
 */
export function varianceNeedsExplanation(report: ShiftReportSummary): boolean {
  return report.snapshot?.variance?.requires_explanation === true;
}

/* ────────────────────────────────────────────────────────────────────────────
   Session
   
   A cookie session, not a token. The workspace shows claims, membership numbers
   and cash positions, and a token kept in localStorage is readable by any
   script that reaches the page. The cookie is HttpOnly and this code never sees
   it.
   
   The CSRF token is the one piece the client does hold, and it comes from the
   server on every session read. It is not stored anywhere persistent -- a stale
   token produces a confusing 403 long after the page that fetched it is gone.
   ──────────────────────────────────────────────────────────────────────────── */

export interface SessionUser {
  readonly username: string;
  readonly display_name: string;
  readonly tenant_id: string;
  readonly tenant_name: string;
  readonly is_platform_admin: boolean;
  readonly is_platform_owner?: boolean;
  readonly must_change_password?: boolean;
}

export interface SessionState {
  readonly authenticated: boolean;
  readonly csrf_token: string;
  readonly user?: SessionUser;
  readonly mfa?: { readonly required: boolean; readonly enrolled: boolean; readonly verified: boolean; readonly reauthenticate: boolean };
}

export interface MfaResult {
  readonly secret?: string;
  readonly qr_svg?: string;
  readonly recovery_codes?: readonly string[] | null;
}

export async function mfaCommand(operation: 'enroll' | 'confirm' | 'verify' | 'reset' | 'recovery',
  data: { current_password?: string; code?: string }, csrfToken: string): Promise<MfaResult> {
  const response = await fetch(`/api/identity/mfa/${operation}/`, {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
    body: JSON.stringify(data),
  });
  const result = await response.json() as MfaResult & { detail?: string };
  if (!response.ok) throw new Error(result.detail ?? 'MFA request failed. Please try again.');
  return result;
}

/** Raised when sign-in is refused. Carries the server's own wording. */
export class SignInError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
    this.name = 'SignInError';
  }
}

const SESSION_PATH = '/api/identity/session/';

export async function changeOwnPassword(currentPassword: string, newPassword: string, csrfToken: string): Promise<void> {
  const response = await fetch('/api/identity/password/change/', {
    method: 'POST', credentials: 'include',
    headers: { 'Content-Type': 'application/json', 'X-CSRFToken': csrfToken },
    body: JSON.stringify({ current_password: currentPassword, new_password: newPassword }),
  });
  if (!response.ok) {
    const payload: unknown = await response.json().catch(() => null);
    throw new Error(apiErrorMessage(payload) ?? 'Password change failed.');
  }
}

/**
 * Read the current session.
 *
 * Never throws for "not signed in" -- that is an answer, not a failure, and
 * treating it as an error is what turns a sign-in page into a broken page.
 */
export async function readSession(signal?: AbortSignal): Promise<SessionState> {
  const request: RequestInit = {
    credentials: 'include',
    headers: { Accept: 'application/json' },
  };
  if (signal) request.signal = signal;

  const response = await fetch(SESSION_PATH, request);
  if (!response.ok) {
    throw new HQApiError(response.status, `Session read failed with ${response.status}.`);
  }
  return (await response.json()) as SessionState;
}

/**
 * Sign in.
 *
 * The caller passes the CSRF token from a prior session read. The password is
 * passed through and not retained here: it exists in the request body and
 * nowhere else in this module.
 */
export async function signIn(
  username: string,
  password: string,
  csrfToken: string,
): Promise<SessionState> {
  const response = await fetch(SESSION_PATH, {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify({ username, password }),
  });

  if (!response.ok) {
    // The server's wording, not ours. It deliberately does not say which of the
    // two fields was wrong, and a client that helpfully guessed would undo
    // that.
    const body = (await response.json().catch(() => null)) as { detail?: string } | null;
    throw new SignInError(
      response.status,
      body?.detail ??
        (response.status === 429
          ? 'Too many attempts. Wait a moment before trying again.'
          : 'Sign-in failed.'),
    );
  }
  return (await response.json()) as SessionState;
}

/** End the session. */
export async function signOut(csrfToken: string): Promise<void> {
  await fetch(SESSION_PATH, {
    method: 'DELETE',
    credentials: 'include',
    headers: { Accept: 'application/json', 'X-CSRFToken': csrfToken },
  });
}

export interface PasswordForgotResult {
  readonly detail: string;
  /** Present only when the API is running with DEBUG=true. */
  readonly dev_reset_uid?: string;
  readonly dev_reset_token?: string;
}

/**
 * Request a password reset.
 *
 * The server always returns a generic success message so the form cannot be
 * used to enumerate accounts. In DEBUG it may also return a reset token for
 * local HQ use without email infrastructure.
 */
export async function requestPasswordReset(
  identity: { readonly email?: string; readonly username?: string },
  csrfToken: string,
): Promise<PasswordForgotResult> {
  const response = await fetch('/api/identity/password/forgot/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify(identity),
  });

  const body = (await response.json().catch(() => null)) as
    | (PasswordForgotResult & { detail?: string })
    | null;

  if (!response.ok) {
    throw new SignInError(
      response.status,
      body?.detail ??
        (response.status === 429
          ? 'Too many attempts. Wait a moment before trying again.'
          : 'Password reset request failed.'),
    );
  }

  // The dev_reset_* keys are omitted entirely rather than set to undefined:
  // under exactOptionalPropertyTypes an explicit undefined is not assignable
  // to an optional property.
  return {
    detail: body?.detail ?? 'If an account matches that identity, password reset instructions have been prepared.',
    ...(body?.dev_reset_uid === undefined ? {} : { dev_reset_uid: body.dev_reset_uid }),
    ...(body?.dev_reset_token === undefined ? {} : { dev_reset_token: body.dev_reset_token }),
  };
}

/** Confirm a password reset with uid + token from the forgot step. */
export async function confirmPasswordReset(
  payload: { readonly uid: string; readonly token: string; readonly password: string },
  csrfToken: string,
): Promise<string> {
  const response = await fetch('/api/identity/password/reset/', {
    method: 'POST',
    credentials: 'include',
    headers: {
      Accept: 'application/json',
      'Content-Type': 'application/json',
      'X-CSRFToken': csrfToken,
    },
    body: JSON.stringify(payload),
  });

  const body = (await response.json().catch(() => null)) as { detail?: string } | null;

  if (!response.ok) {
    throw new SignInError(
      response.status,
      body?.detail ??
        (response.status === 429
          ? 'Too many attempts. Wait a moment before trying again.'
          : 'Password reset failed.'),
    );
  }

  return body?.detail ?? 'Password updated. You can sign in with your new password.';
}

/* ── claims register ───────────────────────────────────────────────────────── */

export interface ClaimFilters {
  readonly submission_state?: string;
  readonly adjudication_state?: string;
  readonly payment_state?: string;
  readonly insurer?: string;
}

/**
 * The full claims register, filtered.
 *
 * Filters go to the server rather than being applied to a fetched page. A
 * client-side filter over one page of results silently reports "3 rejected
 * claims" when the register holds four hundred, and the number looks
 * authoritative because it was counted rather than guessed.
 */
export function loadClaims(
  tenantId: string,
  filters: ClaimFilters = {},
  signal?: AbortSignal,
): Promise<readonly InsuranceClaim[]> {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filters)) {
    if (value) query.set(key, value);
  }
  const suffix = query.toString();
  return getTenantCollection<InsuranceClaim>(
    `/api/insurance/claims/${suffix ? `?${suffix}` : ''}`,
    tenantId,
    signal,
  );
}

/** The states a claim can be filtered by, for building a filter control. */
export const CLAIM_STATES = {
  submission: [
    'DRAFT',
    'VALIDATING',
    'VALIDATION_FAILED',
    'READY_TO_SUBMIT',
    'SUBMITTED',
    'TRANSPORT_ACCEPTED',
    'TRANSPORT_REJECTED',
  ],
  adjudication: [
    'PENDING',
    'MORE_INFO_REQUIRED',
    'PARTIALLY_APPROVED',
    'APPROVED',
    'REJECTED',
    'REVERSED',
  ],
  payment: ['UNPAID', 'PARTIALLY_PAID', 'PAID'],
} as const;

/* ── inventory subsystem ─────────────────────────────────────────────────── */

export interface HQInventoryLocationItem {
  readonly branch: string;
  readonly id: string;
  readonly location_code: string;
  readonly name: string;
  readonly location_type: string;
  readonly status: string;
  readonly branch_name?: string;
  readonly cold_chain_capability?: boolean;
  readonly controlled_drug_capability?: boolean;
  readonly quarantine_capability?: boolean;
  readonly returns_capability?: boolean;
}

export interface HQInventoryBranch {
  readonly code: string;
  readonly id: string;
  readonly name: string;
  readonly organization_name: string;
}

export interface HQInventoryBalanceItem {
  readonly inventory_batch?: string | null;
  readonly id: string;
  readonly location: string;
  readonly sku: string;
  readonly sku_code?: string;
  readonly sku_barcode?: string;
  readonly sku_name?: string;
  readonly location_name?: string;
  readonly batch_number?: string;
  readonly on_hand: string;
  readonly reserved: string;
  readonly quarantined: string;
  readonly damaged: string;
  readonly expired: string;
  readonly available: string;
  readonly quality_status?: string;
  readonly expiry_status?: string;
}

export interface HQInventoryLedgerItem {
  readonly inventory_batch?: string | null;
  readonly id: string;
  readonly entry_type: string;
  readonly sku_code?: string;
  readonly location_name?: string;
  readonly batch_number?: string;
  readonly quantity_delta: string;
  readonly base_quantity_delta: string;
  readonly unit: string;
  readonly source_document_type: string;
  readonly source_document_id: string;
  readonly source_line_id?: string | null;
  readonly transaction_timestamp: string;
  readonly reason_code?: string;
  readonly notes?: string;
}

export interface HQInventoryBatchItem {
  readonly id: string;
  readonly sku: string;
  readonly sku_code?: string;
  readonly manufacturer_batch_number: string;
  readonly manufacture_date: string | null;
  readonly expiry_date: string;
  readonly quality_status: string;
  readonly recall_status: string;
}

export interface HQInventoryReservationItem {
  readonly id: string;
  readonly sku_code?: string;
  readonly location_name?: string;
  readonly batch_number?: string | null;
  readonly requested_quantity: string;
  readonly allocated_quantity: string;
  readonly status: string;
  readonly created_at: string;
}

export interface HQStockTransferAllocation {
  readonly batch_id: string;
  readonly batch_number: string;
  readonly dispatched_quantity: string;
  readonly received_quantity: string;
  readonly damaged_quantity: string;
  readonly lost_quantity?: string;
  readonly remaining_quantity: string;
}

export interface HQStockTransferLine {
  readonly id: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly sku_barcode: string;
  readonly sku_name: string;
  readonly batch: string | null;
  readonly batch_number: string | null;
  readonly requested_quantity: string;
  readonly allocated_quantity: string;
  readonly dispatched_quantity: string;
  readonly received_quantity: string;
  readonly rejected_quantity: string;
  readonly damaged_quantity: string;
  readonly lost_quantity?: string;
  readonly unit: string;
  readonly discrepancy_reason: string;
  readonly dispatch_allocations: readonly HQStockTransferAllocation[];
}

export interface HQStockTransfer {
  readonly allowed_decisions?: readonly ('REJECT' | 'CANCEL')[];
  readonly decision_reason?: string;
  readonly decided_by_username?: string | null;
  readonly id: string;
  readonly transfer_number: string;
  readonly source_branch: string;
  readonly source_branch_name: string;
  readonly destination_branch: string;
  readonly destination_branch_name: string;
  readonly source_location: string;
  readonly source_location_name: string;
  readonly destination_location: string;
  readonly destination_location_name: string;
  readonly status: string;
  readonly requested_by_username: string | null;
  readonly approved_by_username: string | null;
  readonly dispatched_by_username: string | null;
  readonly received_by_username: string | null;
  readonly dispatch_timestamp: string | null;
  readonly receipt_timestamp: string | null;
  readonly reason: string;
  readonly document_reference: string;
  readonly lines: readonly HQStockTransferLine[];
  readonly created_at: string;
  readonly updated_at: string;
}

export interface HQStockTransferDraft {
  readonly transfer_number: string;
  readonly source_location: string;
  readonly destination_location: string;
  readonly reason: string;
  readonly document_reference: string;
  readonly lines: readonly {
    readonly sku: string;
    readonly quantity: string;
  }[];
}

export interface HQStockTransferReceipt {
  readonly idempotency_key: string;
  readonly lines: readonly {
    readonly line_id: string;
    readonly batch_id: string;
    readonly quantity: string;
    readonly damaged: string;
    readonly discrepancy_reason: string;
  }[];
}

export interface HQStocktakeCount {
  readonly unit?: string;
  readonly updated_at?: string;
  readonly voided?: boolean;
  readonly void_reason?: string;
  readonly first_count?: string | null;
  readonly recount?: string | null;
  readonly final_approved_count?: string | null;
  readonly id: string;
  readonly location: string;
  readonly location_name: string;
  readonly sku: string;
  readonly sku_code: string;
  readonly sku_name: string;
  readonly batch: string | null;
  readonly batch_number: string | null;
  readonly expected_quantity: string | null;
  readonly counted_quantity: string | null;
  readonly variance: string | null;
  readonly reason: string;
  readonly counter: string | null;
  readonly timestamp: string | null;
}

export interface HQStocktakeSession {
  readonly actions?: readonly ('COUNT' | 'SUBMIT' | 'RETURN' | 'POST' | 'CANCEL')[];
  readonly submitted_at?: string | null;
  readonly submitted_by_username?: string | null;
  readonly review_note?: string;
  readonly posting_reason?: string;
  readonly cancellation_reason?: string;
  readonly completeness?: { readonly snapshot_available: boolean; readonly required_lines: number; readonly counted_lines: number; readonly missing_lines: readonly { readonly location_id: string; readonly sku_id: string; readonly batch_id: string | null; readonly location_name: string; readonly sku_name: string; readonly sku_code: string; readonly batch_number: string | null }[]; readonly unconfirmed_empty_location_ids: readonly string[]; readonly complete: boolean };
  readonly id: string;
  readonly branch: string;
  readonly branch_name: string;
  readonly locations: readonly string[];
  readonly scope: string;
  readonly status: string;
  readonly document_number: string;
  readonly start_time: string | null;
  readonly end_time: string | null;
  readonly created_by_username: string | null;
  readonly approved_by_username: string | null;
  readonly counts: readonly HQStocktakeCount[];
  readonly created_at: string;
  readonly updated_at: string;
}

export const loadInventoryLocations = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryLocationItem>('/api/inventory/locations/', tenantId, signal);

export const loadInventoryLocationPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQInventoryLocationItem>('/api/inventory/locations/', tenantId, query, {}, signal);

export const loadInventoryBalancePage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQInventoryBalanceItem>('/api/inventory/balances/', tenantId, query, {}, signal);

export const loadInventoryLedgerPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQInventoryLedgerItem>('/api/inventory/ledger/', tenantId, query, {}, signal);

export const loadInventoryBatchPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQInventoryBatchItem>('/api/inventory/batches/', tenantId, query, {}, signal);

export const loadInventoryReservationPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQInventoryReservationItem>('/api/inventory/reservations/', tenantId, query, {}, signal);

export const loadInventoryBranches = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryBranch>('/api/inventory/locations/branches/', tenantId, signal);

export const provisionInventoryLocation = (
  payload: { readonly branch_id: string; readonly location_code: string; readonly name: string; readonly location_type: string },
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQInventoryLocationItem>(
  '/api/inventory/locations/provision/',
  'POST',
  payload,
  csrfToken,
  tenantId,
);

export const loadInventoryBalances = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryBalanceItem>('/api/inventory/balances/', tenantId, signal);

export const loadInventoryLedger = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryLedgerItem>('/api/inventory/ledger/', tenantId, signal);

export const loadInventoryBatches = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryBatchItem>('/api/inventory/batches/', tenantId, signal);

export const loadInventoryReservations = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQInventoryReservationItem>('/api/inventory/reservations/', tenantId, signal);

export const loadStockTransfers = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQStockTransfer>('/api/inventory/transfers/', tenantId, signal);

export const loadStocktakes = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<HQStocktakeSession>('/api/inventory/stocktakes/', tenantId, signal);

export const loadStockTransferPage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQStockTransfer>('/api/inventory/transfers/', tenantId, query, {}, signal);

export type HQStocktakeSummary = Pick<HQStocktakeSession, 'id' | 'branch_name' | 'scope' | 'status' | 'document_number' | 'created_at'> & {
  readonly count_lines: number;
};

export const loadStocktakePage = (tenantId: string, query: WorkspacePageQuery, signal?: AbortSignal) =>
  loadWorkspacePage<HQStocktakeSummary>('/api/inventory/stocktakes/', tenantId, query, {}, signal);

export const loadStocktakeSession = (id: string, tenantId: string, signal?: AbortSignal) =>
  getTenantJson<HQStocktakeSession>(`/api/inventory/stocktakes/${encodeURIComponent(id)}/`, tenantId, signal);

export const loadStocktakeAccess = (tenantId: string, signal?: AbortSignal) =>
  getTenantJson<{ readonly can_manage: boolean }>('/api/inventory/stocktakes/access/', tenantId, signal);

export const reviseStocktake = (sessionId: string, action: 'recount' | 'void-count' | 'cancel' | 'confirm-empty-location' | 'submit-review' | 'return-to-counting', payload: unknown, tenantId: string, csrfToken: string) =>
  mutateJson<HQStocktakeSession>(`/api/inventory/stocktakes/${encodeURIComponent(sessionId)}/${action}/`, 'POST', payload, csrfToken, tenantId);

export const openStocktake = (
  payload: { readonly branch_id: string; readonly location_ids: readonly string[]; readonly scope: string; readonly document_number: string },
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStocktakeSession>('/api/inventory/stocktakes/', 'POST', payload, csrfToken, tenantId);

export const recordStocktakeCount = (
  sessionId: string,
  payload: { readonly location_id: string; readonly sku_id: string; readonly batch_id: string | null; readonly counted_quantity: string; readonly reason: string },
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStocktakeSession>(`/api/inventory/stocktakes/${encodeURIComponent(sessionId)}/counts/`, 'POST', payload, csrfToken, tenantId);

export const postStocktakeVariances = (sessionId: string, decision: { readonly reason: string; readonly expected_updated_at: string }, tenantId: string, csrfToken: string) =>
  mutateJson<HQStocktakeSession>(`/api/inventory/stocktakes/${encodeURIComponent(sessionId)}/post-variances/`, 'POST', decision, csrfToken, tenantId);

export const createStockTransfer = (
  payload: HQStockTransferDraft,
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStockTransfer>(
  '/api/inventory/transfers/',
  'POST',
  payload,
  csrfToken,
  tenantId,
);

export const approveStockTransfer = (
  transferId: string,
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStockTransfer>(
  `/api/inventory/transfers/${transferId}/approve/`,
  'POST',
  {},
  csrfToken,
  tenantId,
);

export const decideStockTransfer = (transferId: string, action: 'reject' | 'cancel', reason: string, tenantId: string, csrfToken: string) =>
  mutateJson<HQStockTransfer>(`/api/inventory/transfers/${encodeURIComponent(transferId)}/${action}/`, 'POST', { reason }, csrfToken, tenantId);

export const dispatchStockTransfer = (
  transferId: string,
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStockTransfer>(
  `/api/inventory/transfers/${transferId}/dispatch/`,
  'POST',
  {},
  csrfToken,
  tenantId,
);

export const receiveStockTransfer = (
  transferId: string,
  payload: HQStockTransferReceipt,
  tenantId: string,
  csrfToken: string,
) => mutateJson<HQStockTransfer>(
  `/api/inventory/transfers/${transferId}/receive/`,
  'POST',
  payload,
  csrfToken,
  tenantId,
);

/* ── sales & fulfilment subsystem ────────────────────────────────────────── */

export interface HQQuotationItem {
  readonly id: string;
  readonly quotation_number: string;
  readonly customer_name?: string;
  readonly total: Money;
  readonly currency: string;
  readonly status: string;
  readonly issue_date: string;
  readonly valid_until: string | null;
}

export interface HQPickingWaveItem {
  readonly id: string;
  readonly wave_number: string;
  readonly status: string;
  readonly created_at: string;
}

export interface HQPickingTaskItem {
  readonly id: string;
  readonly sales_order_number?: string;
  readonly sku_code?: string;
  readonly requested_quantity: string;
  readonly picked_quantity: string;
  readonly status: string;
}

export interface HQPackingSessionItem {
  readonly id: string;
  readonly session_number: string;
  readonly sales_order_number?: string;
  readonly status: string;
}

export interface HQPackageItem {
  readonly id: string;
  readonly package_number: string;
  readonly sales_order_number?: string;
  readonly temperature_zone: string;
  readonly status: string;
}

export interface HQDeliveryRecordItem {
  readonly id: string;
  readonly dispatch_number?: string;
  readonly recipient_name?: string;
  readonly status: string;
  readonly delivered_at: string | null;
}

export interface HQSalesReturnItem {
  readonly id: string;
  readonly return_number: string;
  readonly sales_order_number?: string;
  readonly customer_name?: string;
  readonly status: string;
  readonly reason?: string;
}

export interface HQSalesOrderHoldItem {
  readonly id: string;
  readonly sales_order_number?: string;
  readonly hold_type: string;
  readonly reason: string;
  readonly is_active: boolean;
  readonly placed_at: string;
}

export const loadQuotations = (signal?: AbortSignal) =>
  getCollection<HQQuotationItem>('/api/sales/quotations/', signal);

export const loadPickingWaves = (signal?: AbortSignal) =>
  getCollection<HQPickingWaveItem>('/api/sales/picking-waves/', signal);

export const loadPickingTasks = (signal?: AbortSignal) =>
  getCollection<HQPickingTaskItem>('/api/sales/picking-tasks/', signal);

export const loadPackingSessions = (signal?: AbortSignal) =>
  getCollection<HQPackingSessionItem>('/api/sales/packing-sessions/', signal);

export const loadPackages = (signal?: AbortSignal) =>
  getCollection<HQPackageItem>('/api/sales/packages/', signal);

export const loadDeliveryRecords = (signal?: AbortSignal) =>
  getCollection<HQDeliveryRecordItem>('/api/sales/deliveries/', signal);

export const loadSalesReturns = (signal?: AbortSignal) =>
  getCollection<HQSalesReturnItem>('/api/sales/returns/', signal);

export const loadSalesOrderHolds = (signal?: AbortSignal) =>
  getCollection<HQSalesOrderHoldItem>('/api/sales/order-holds/', signal);

export interface CommerceDraftLine { readonly id: string; readonly sku: string; readonly requested_quantity: string; readonly unit: string; readonly description_snapshot: string }
export interface CommerceDraft { readonly id: string; readonly order_number?: string; readonly quotation_number?: string; readonly customer: string; readonly customer_name: string; readonly branch: string; readonly status: string; readonly lines: readonly CommerceDraftLine[] }
export interface CommerceTask extends HQPickingTaskItem { readonly sales_order: string; readonly batch: string; readonly sales_order_line: string; readonly short_quantity: string }
export interface CommerceSession extends HQPackingSessionItem { readonly sales_order: string; readonly session_number: string }
export interface CommercePackage extends HQPackageItem { readonly sales_order: string; readonly packing_session: string; readonly lines: readonly { readonly id: string; readonly sku: string; readonly quantity: string }[] }
export interface CommerceDispatch { readonly id: string; readonly dispatch_number: string; readonly sales_order: string; readonly status: string; readonly lines: readonly { readonly id: string; readonly sku: string; readonly quantity: string; readonly unit: string }[] }
export interface CommerceDesk {
  readonly options: { readonly branches: readonly { readonly id: string; readonly code: string; readonly name: string }[]; readonly customers: readonly { readonly id: string; readonly legal_name: string; readonly customer_number: string }[]; readonly addresses: readonly { readonly id: string; readonly customer_id: string; readonly address_code: string; readonly address_line1: string; readonly city: string }[] };
  readonly skus: readonly HQSku[]; readonly orders: readonly CommerceDraft[]; readonly quotations: readonly CommerceDraft[];
  readonly tasks: readonly CommerceTask[]; readonly sessions: readonly CommerceSession[]; readonly packages: readonly CommercePackage[]; readonly dispatches: readonly CommerceDispatch[];
}
export async function loadCommerceDesk(signal?: AbortSignal): Promise<CommerceDesk> {
  const [options, skus, orders, quotations, tasks, sessions, packages, dispatches] = await Promise.all([
    getTenantJson<CommerceDesk['options']>('/api/sales/orders/workspace-options/', '', signal),
    getCollection<HQSku>('/api/medicines/skus/', signal), getCollection<CommerceDraft>('/api/sales/orders/', signal),
    getCollection<CommerceDraft>('/api/sales/quotations/', signal), getCollection<CommerceTask>('/api/sales/picking-tasks/', signal),
    getCollection<CommerceSession>('/api/sales/packing-sessions/', signal), getCollection<CommercePackage>('/api/sales/packages/', signal),
    getCollection<CommerceDispatch>('/api/sales/dispatches/', signal),
  ]);
  return { options, skus, orders, quotations, tasks, sessions, packages, dispatches };
}
export const runCommerceCommand = (resource: 'orders' | 'quotations' | 'picking-tasks' | 'packing-sessions' | 'packages' | 'dispatches', id: string, action: string, payload: unknown, csrfToken: string) =>
  mutateJson<CommerceDraft>(`/api/sales/${resource}/${id ? `${encodeURIComponent(id)}/` : ''}${action ? `${encodeURIComponent(action)}/` : ''}`, 'POST', payload, csrfToken);

/* ── regulatory alerts and recalls ────────────────────────────────────────── */

export interface RegulatoryAlert {
  readonly id: string;
  readonly alert_reference: string;
  readonly title: string;
  readonly severity: 'CRITICAL' | 'HIGH' | 'MEDIUM' | 'LOW';
  readonly status: string;
  readonly issuing_regulator?: string;
  readonly regulator_issue_date: string | null;
  readonly ppb_registration_number: string;
  readonly gtin: string;
  readonly product_name: string;
  readonly manufacturer_name?: string;
  readonly affected_batches?: readonly string[];
  readonly description?: string;
  readonly recommended_action?: string;
  readonly truth_label: string;
  readonly ingested_at: string;
}

export interface RegulatoryImpact {
  readonly id: string;
  readonly alert: string;
  readonly alert_reference: string;
  readonly alert_title: string;
  readonly alert_severity: string;
  readonly tenant: string;
  readonly tenant_name: string;
  readonly state: string;
  readonly quarantined_at: string | null;
  readonly affected_batches: readonly string[];
  readonly quarantined_stock_count: number;
  readonly prior_dispense_trace_required: boolean;
  readonly prior_dispense_patient_count: number;
  readonly notes: string;
  readonly actions: readonly RegulatoryAction[];
  readonly can_manage?: boolean;
  readonly closure?: {
    readonly regulator_withdrawal_reference: string;
    readonly compliance_review_notes: string;
    readonly closed_at: string;
  } | null;
  readonly created_at: string;
}

export interface RegulatoryAction {
  readonly id: string;
  readonly impact: string;
  readonly action_type: string;
  readonly performed_at: string;
  readonly performed_by_name: string;
  readonly notes: string;
  readonly evidence_payload: Readonly<Record<string, unknown>>;
}

const platformRecallPath = '/api/nif/platform/recalls/';
const tenantRecallImpactPath = '/api/nif/recalls/impacts/';

export const loadRegulatoryAlerts = (signal?: AbortSignal) =>
  getCollection<RegulatoryAlert>(platformRecallPath, signal);

export const loadRegulatoryAlert = (id: string, signal?: AbortSignal) =>
  getTenantJson<RegulatoryAlert>(`${platformRecallPath}${encodeURIComponent(id)}/`, '', signal);

export const loadRegulatoryImpacts = (tenantId: string, signal?: AbortSignal) =>
  getTenantCollection<RegulatoryImpact>(tenantRecallImpactPath, tenantId, signal);

export const ingestRegulatoryAlert = (
  payload: Readonly<Record<string, unknown>>,
  csrfToken: string,
) => mutateJson<RegulatoryAlert>(platformRecallPath, 'POST', payload, csrfToken);

export const activateRegulatoryAlert = (alertId: string, csrfToken: string) =>
  mutateJson<RegulatoryAlert>(`${platformRecallPath}${encodeURIComponent(alertId)}/activate/`, 'POST', {}, csrfToken);

export const quarantineRegulatoryBatches = (
  alertId: string,
  payload: Readonly<Record<string, unknown>>,
  csrfToken: string,
) => mutateJson<RegulatoryImpact>(`${platformRecallPath}${encodeURIComponent(alertId)}/quarantine/`, 'POST', payload, csrfToken);

export const quarantineTenantRegulatoryImpact = (
  impactId: string,
  payload: Readonly<Record<string, unknown>>,
  csrfToken: string,
  tenantId: string,
) => mutateJson<RegulatoryImpact>(`${tenantRecallImpactPath}${encodeURIComponent(impactId)}/quarantine/`, 'POST', payload, csrfToken, tenantId);

export const recordRegulatoryNoImpact = (
  impactId: string, payload: { evidence_reference: string; notes: string; checked_prior_dispensing: boolean }, csrfToken: string, tenantId: string,
) => mutateJson<RegulatoryImpact>(`${tenantRecallImpactPath}${encodeURIComponent(impactId)}/not-affected/`, 'POST', payload, csrfToken, tenantId);

export const recordRegulatoryAction = (
  impactId: string,
  payload: Readonly<Record<string, unknown>>,
  csrfToken: string,
  tenantId: string,
) => mutateJson<RegulatoryAction>(`${tenantRecallImpactPath}${encodeURIComponent(impactId)}/actions/`, 'POST', payload, csrfToken, tenantId);

export const closeRegulatoryImpact = (
  impactId: string,
  payload: Readonly<Record<string, unknown>>,
  csrfToken: string,
  tenantId: string,
) => mutateJson<unknown>(`${tenantRecallImpactPath}${encodeURIComponent(impactId)}/close/`, 'POST', payload, csrfToken, tenantId);

export interface InventoryChange {
  readonly id: string; readonly kind: string; readonly status: string;
  readonly payload: Readonly<Record<string, string>>; readonly reason: string;
  readonly review_context?: Readonly<Record<string, unknown>>;
  readonly requested_by: number; readonly requested_by_name: string;
  readonly decided_by_name: string | null; readonly decision_reason: string;
}
export interface InventoryValuation {
  readonly method: string; readonly currency: string; readonly known_value: string;
  readonly complete: boolean; readonly unvalued_lines: number; readonly note: string;
  readonly rows: readonly { readonly balance_id: string; readonly sku_id: string; readonly sku_code: string; readonly sku_name: string;
    readonly location_id: string; readonly location: string; readonly batch_id: string; readonly batch_number: string;
    readonly quality_status: string; readonly quantity: string; readonly unit_cost: string | null; readonly value: string | null }[];
}
export const loadInventoryChanges = (tenantId: string, signal?: AbortSignal) => getTenantCollection<InventoryChange>('/api/inventory/changes/', tenantId, signal);
export const loadInventoryValuation = (tenantId: string, signal?: AbortSignal) => getTenantJson<InventoryValuation>('/api/inventory/changes/valuation/', tenantId, signal);
export const inventoryCommand = <T>(path: string, payload: unknown, csrfToken: string, tenantId: string) => mutateJson<T>(path, 'POST', payload, csrfToken, tenantId);
export async function downloadInventoryCountTemplate(sessionId: string, tenantId: string): Promise<void> {
  const response = await fetch(`/api/inventory/stocktakes/${encodeURIComponent(sessionId)}/count-template/`, { credentials: 'include', headers: { Accept: 'application/json', ...tenantHeaders(tenantId) } });
  if (!response.ok) throw new HQApiError(response.status, apiErrorMessage(await response.json().catch(() => null)) ?? 'Could not download the physical count sheet.');
  const url = URL.createObjectURL(await response.blob());
  const link = document.createElement('a'); link.href = url; link.download = `stocktake-${sessionId}.csv`; link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export const downloadStocktakeReport = (sessionId: string, tenantId: string) =>
  downloadItemSetupCsv(`/api/inventory/stocktakes/${encodeURIComponent(sessionId)}/reconciliation-report/`, tenantId,
    `stocktake-reconciliation-${sessionId}.csv`, 'Could not download the stocktake reconciliation report.', 'application/json');

export interface ReplenishmentPolicy {
  readonly id: string; readonly branch: string; readonly sku: string; readonly sku_code: string; readonly unit: string;
  readonly destination: string; readonly destination_name: string; readonly safety_stock: string; readonly reorder_point: string;
  readonly target_stock: string; readonly order_multiple: number; readonly lead_days: number; readonly enabled: boolean;
}
export interface ReplenishmentItem {
  readonly id: string; readonly sku_code: string; readonly recommended_quantity: string; readonly snapshot: Readonly<Record<string, string>>;
  readonly status: string; readonly reason: string; readonly requisition_number: string | null;
}
export interface WarehouseItem {
  readonly id: string; readonly task_type: string; readonly status: string; readonly source_type: string; readonly source_id: string;
  readonly assigned_user: string | null; readonly assigned_name: string | null; readonly evidence: string;
}
export interface InventoryPlanningContext {
  readonly skus: readonly { readonly id: string; readonly code: string; readonly name: string; readonly unit: string }[];
  readonly operators: readonly { readonly id: string; readonly name: string }[];
  readonly sources: Readonly<Record<string, readonly { readonly id: string; readonly label: string; readonly status: string }[]>>;
}
export const loadReplenishmentPolicies = (tenantId: string, signal?: AbortSignal) => getTenantCollection<ReplenishmentPolicy>('/api/inventory/replenishment-policies/', tenantId, signal);
export const loadReplenishment = (tenantId: string, signal?: AbortSignal) => getTenantCollection<ReplenishmentItem>('/api/inventory/replenishment/', tenantId, signal);
export const loadWarehouseTasks = (tenantId: string, signal?: AbortSignal) => getTenantCollection<WarehouseItem>('/api/inventory/warehouse-tasks/', tenantId, signal);
export const loadInventoryPlanningContext = (tenantId: string, signal?: AbortSignal) => getTenantJson<InventoryPlanningContext>('/api/inventory/warehouse-tasks/context/', tenantId, signal);
