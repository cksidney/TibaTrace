import { IntakeModal } from './IntakeModal.js';
import { createPortal } from 'react-dom';
import { useEffect, useId, useRef, useState } from 'react';
import type { FormEvent, KeyboardEvent, ReactNode } from 'react';

import {
  formatMoney,
  WORKSPACE_PAGE_SIZE,
  HQApiError,
  loadProcurementData,
  procurementCommand,
} from './api.js';
import type {
  HQOverview,
  ProcurementBatch,
  ProcurementData,
  ProcurementReceipt,
  ProcurementReturn,
  ProcurementSupplier,
} from './api.js';
import { Icon } from './icons.js';
import type { IconName } from './icons.js';
import { ListPagination, ListSearch, useLocalList } from './SearchableList.js';
import './ProcurementWorkspace.css';

interface ProcurementWorkspaceProps {
  readonly csrfToken: string;
  readonly overview: HQOverview;
}

type ProcurementTab =
  | 'suppliers'
  | 'requisitions'
  | 'orders'
  | 'receiving'
  | 'quality'
  | 'reconciliation';

type RecordDetails = {
  readonly kind: 'details';
  readonly title: string;
  readonly reference: string;
  readonly status: string;
  readonly detail?: string;
  readonly lines: readonly {
    readonly id: string;
    readonly sku: string;
    readonly quantities: readonly (readonly [string, string | number])[];
  }[];
};

type DialogMode =
  | RecordDetails
  | {
    readonly kind: 'confirm';
    readonly confirmation: string;
    readonly message: string;
    readonly path: string;
    readonly payload: unknown;
    readonly record: string;
    readonly submitLabel: string;
    readonly title: string;
  }
  | { readonly kind: 'supplier' }
  | { readonly kind: 'qualification'; readonly supplier: ProcurementSupplier }
  | { readonly kind: 'suspend-supplier'; readonly supplier: ProcurementSupplier }
  | { readonly kind: 'requisition' }
  | { readonly kind: 'order' }
  | { readonly kind: 'receipt' }
  | { readonly kind: 'receive-batch'; readonly receipt: ProcurementReceipt }
  | { readonly kind: 'inspection'; readonly receipt: ProcurementReceipt }
  | { readonly kind: 'release'; readonly batch: ProcurementBatch }
  | { readonly kind: 'quality-decision'; readonly batch: ProcurementBatch }
  | { readonly kind: 'quarantine'; readonly batch: ProcurementBatch }
  | { readonly kind: 'return' }
  | { readonly kind: 'return-credit'; readonly item: ProcurementReturn }
  | { readonly kind: 'reject-return'; readonly item: ProcurementReturn }
  | { readonly kind: 'match' }
  | null;

type CommandDialog = Exclude<DialogMode, RecordDetails | null>;

interface DraftLine {
  readonly id: string;
  readonly quantity: string;
  readonly referenceId: string;
  readonly requiresColdChain: boolean;
  readonly unitCost: string;
}

const procurementTabs: readonly { readonly key: ProcurementTab; readonly icon: IconName; readonly label: string }[] = [
  { key: 'suppliers', icon: 'building', label: 'Suppliers' },
  { key: 'requisitions', icon: 'docs', label: 'Requisitions' },
  { key: 'orders', icon: 'store', label: 'Purchase orders' },
  { key: 'receiving', icon: 'inventory', label: 'Receiving' },
  { key: 'quality', icon: 'shield', label: 'Quality release' },
  { key: 'reconciliation', icon: 'check', label: 'Returns & matching' },
];

function linkedProcurementTab(): ProcurementTab {
  if (window.location.hash === '#operations/orders') return 'orders';
  if (window.location.hash === '#operations/quality') return 'quality';
  if (window.location.hash === '#operations/receiving') return 'receiving';
  return 'suppliers';
}

export function ProcurementWorkspace({
  csrfToken,
  overview,
}: ProcurementWorkspaceProps) {
  const selectableTenants = overview.network_items.filter((item) => item.status === 'ACTIVE');
  const [tenantSelection, setTenantSelection] = useState('');
  const selectedTenant = selectableTenants.find((item) => item.id === tenantSelection);
  const tenantId = overview.is_platform_overview
    ? selectedTenant?.id || overview.tenant_id || selectableTenants[0]?.id || ''
    : overview.tenant_id;
  return (
    <section className="procurement-page" aria-label="Procurement & Supply">
      {overview.is_platform_overview && selectableTenants.length > 0 ? (
        <div className="procurement-scope">
          <label className="business-field">
            <span>Operating tenant</span>
            <select value={tenantId} onChange={(event) => setTenantSelection(event.target.value)}>
              {selectableTenants.map((tenant) => <option key={tenant.id} value={tenant.id}>{tenant.name}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      <TenantProcurement key={tenantId} csrfToken={csrfToken} tenantId={tenantId} />
    </section>
  );
}

function TenantProcurement({ csrfToken, tenantId }: { readonly csrfToken: string; readonly tenantId: string }) {
  const [data, setData] = useState<ProcurementData | null>(null);
  const [failed, setFailed] = useState(false);
  const [revision, setRevision] = useState(0);
  const [tab, setTab] = useState<ProcurementTab>(linkedProcurementTab);
  const [dialog, setDialog] = useState<DialogMode>(null);
  const [notice, setNotice] = useState('');
  const tabId = useId();
  const tabList = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const openLinkedTab = () => {
      const linked = linkedProcurementTab();
      if (linked !== 'suppliers') setTab(linked);
    };
    window.addEventListener('hashchange', openLinkedTab);
    return () => window.removeEventListener('hashchange', openLinkedTab);
  }, []);

  useEffect(() => {
    if (!tenantId) return;
    const controller = new AbortController();
    setFailed(false);
    loadProcurementData(tenantId, controller.signal).then((fresh) => {
      if (!controller.signal.aborted) setData(fresh);
    }).catch(() => {
      if (!controller.signal.aborted) setFailed(true);
    });
    return () => controller.abort();
  }, [tenantId, revision]);

  const metrics = {
    suppliers: data?.suppliers.filter((item) => item.purchase_eligible).length,
    requisitions: data?.requisitions.filter((item) => ['DRAFT', 'SUBMITTED', 'UNDER_REVIEW', 'APPROVED', 'PARTIALLY_ORDERED'].includes(item.status)).length,
    orders: data?.orders.filter((item) => !['CLOSED', 'CANCELLED', 'FULLY_RECEIVED'].includes(item.status)).length,
    quality: data?.batches.filter((item) => item.quality_status !== 'RELEASED').length,
  };

  function handleTabKey(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const step = event.key === 'ArrowRight' ? index + 1 : event.key === 'ArrowLeft' ? index - 1 : null;
    const target = event.key === 'Home' ? 0 : event.key === 'End' ? procurementTabs.length - 1 : step;
    if (target === null) return;
    event.preventDefault();
    const next = procurementTabs[(target + procurementTabs.length) % procurementTabs.length];
    if (!next) return;
    setTab(next.key);
    setNotice('');
    tabList.current?.querySelector<HTMLButtonElement>(`[data-tab="${next.key}"]`)?.focus();
  }

  if (!tenantId) {
    return (
      <article className="panel procurement-empty">
        <Icon name="building" />
        <h2>No active tenant workspace</h2>
        <p>Create or activate a tenant before starting procurement.</p>
      </article>
    );
  }

  return (
    <>
      <section className="procurement-metrics" aria-label="Procurement totals">
        <ProcurementMetric icon="building" label="Purchase-ready suppliers" onActivate={() => setTab('suppliers')} value={metrics.suppliers} />
        <ProcurementMetric icon="docs" label="Open requisitions" onActivate={() => setTab('requisitions')} value={metrics.requisitions} />
        <ProcurementMetric icon="store" label="Open purchase orders" onActivate={() => setTab('orders')} value={metrics.orders} />
        <ProcurementMetric icon="shield" label="Batches not released" onActivate={() => setTab('quality')} value={metrics.quality} />
      </section>

      <article className="panel procurement-workspace">
        <div className="procurement-tabs" ref={tabList} role="tablist" aria-label="Procurement workspaces">
          {procurementTabs.map((item, index) => (
            <button
              aria-controls={`${tabId}-panel`}
              aria-selected={tab === item.key}
              data-tab={item.key}
              id={`${tabId}-${item.key}`}
              key={item.key}
              onClick={() => { setTab(item.key); setNotice(''); }}
              onKeyDown={(event) => handleTabKey(event, index)}
              role="tab"
              tabIndex={tab === item.key ? 0 : -1}
              type="button"
            >
              <Icon name={item.icon} />
              <span>{item.label}</span>
              {data ? <b>{tabCount(item.key, data)}</b> : null}
            </button>
          ))}
        </div>

        {notice ? <div className="procurement-notice" role="status"><Icon name="check" /> {notice}</div> : null}
        <div id={`${tabId}-panel`} role="tabpanel" aria-labelledby={`${tabId}-${tab}`} tabIndex={0}>
          {failed ? (
            <div className="procurement-load-error" role="alert">
              <Icon name="alert" /><span>Procurement data could not be loaded for this tenant.</span>
              <button className="secondary-button" type="button" onClick={() => setRevision((value) => value + 1)}>Try again</button>
            </div>
          ) : !data ? (
            <div className="procurement-loading" role="status"><Icon className="spin" name="refresh" /> Loading procurement workspace…</div>
          ) : (
            <>
              {tab === 'suppliers' && <SuppliersTab data={data} onDialog={setDialog} />}
              {tab === 'requisitions' && <RequisitionsTab data={data} onDialog={setDialog} />}
              {tab === 'orders' && <OrdersTab data={data} onDialog={setDialog} />}
              {tab === 'receiving' && <ReceivingTab data={data} onDialog={setDialog} />}
              {tab === 'quality' && <QualityTab data={data} onDialog={setDialog} />}
              {tab === 'reconciliation' && <ReconciliationTab data={data} onDialog={setDialog} />}
            </>
          )}
        </div>
      </article>

      {dialog?.kind === 'details' ? (
        <ProcurementDetails dialog={dialog} onClose={() => setDialog(null)} />
      ) : dialog && data ? (
        <ProcurementDialog
          csrfToken={csrfToken}
          data={data}
          dialog={dialog}
          onClose={() => setDialog(null)}
          onSaved={(message) => {
            setDialog(null);
            setNotice(message);
            setRevision((value) => value + 1);
          }}
          tenantId={tenantId}
        />
      ) : null}
    </>
  );
}

function SuppliersTab({
  data,
  onDialog,
}: ProcurementTabProps) {
  const suppliers = useLocalList(data.suppliers, (item) => [
    item.legal_name, item.trading_name, item.supplier_code, titleCase(item.status), titleCase(item.risk_category),
    item.purchase_eligible ? 'Purchase ready' : 'Purchase blocked',
  ].join(' '));
  const pendingLicences = data.qualifications.filter((item) => item.verification_status === 'PENDING');
  const qualifications = useLocalList(pendingLicences,
    (item) => [item.supplier_code, item.licence_number, titleCase(item.qualification_type), item.issuing_authority].join(' '));
  return (
    <section className="procurement-section">
      <ProcurementHeader
        action="Register supplier"
        onAction={() => onDialog({ kind: 'supplier' })}
        title="Supplier register"
      />
      {data.suppliers.length ? (
        <>
          <ProcurementList label="Search suppliers" list={suppliers}>
            <div className="procurement-table">
              <table role="table">
                <thead><tr role="row"><th scope="col" role="columnheader">Supplier</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Risk</th><th scope="col" role="columnheader">Qualifications</th><th scope="col" role="columnheader">Terms</th><th scope="col" role="columnheader">Actions</th></tr></thead>
                <tbody>
                  {suppliers.rows.map((supplier) => {
                    const supplierQualifications = data.qualifications.filter((item) => item.supplier === supplier.id);
                    const verified = supplierQualifications.filter((item) => item.verification_status === 'VERIFIED').length;
                    return (
                      <tr role="row" key={supplier.id}>
                        <td role="cell" data-label="Supplier"><strong>{supplier.legal_name}</strong><small className="tenant-slug">{supplier.supplier_code}</small></td>
                        <td role="cell" data-label="Status"><ProcurementStatus value={supplier.status} /></td>
                        <td role="cell" data-label="Risk">{titleCase(supplier.risk_category)}</td>
                        <td role="cell" data-label="Qualifications">
                          <strong>{verified}/{supplierQualifications.length}</strong>
                          <small className="tenant-slug">verified/current</small>
                          <span
                            className={`supplier-readiness ${supplier.purchase_eligible ? 'ready' : 'blocked'}`}
                          >
                            {supplier.purchase_eligible ? 'Purchase ready' : 'Purchase blocked'}
                          </span>
                          {supplier.eligibility_reasons.length > 0 && !supplier.purchase_eligible ? <details className="procurement-reasons">
                            <summary>Why blocked?</summary>
                            <ul>{supplier.eligibility_reasons.map((reason) => <li key={reason}>{reason}</li>)}</ul>
                          </details> : null}
                        </td>
                        <td role="cell" data-label="Terms"><small>{supplier.payment_terms} · {supplier.default_currency}</small></td>
                        <td role="cell" data-label="Actions">
                          <div className="tenant-row-actions">
                            <button onClick={() => onDialog({ kind: 'qualification', supplier })} type="button">Add licence</button>
                            {supplier.status === 'PROSPECTIVE' || supplier.status === 'UNDER_REVIEW' ? (
                              <button onClick={() => onDialog(confirmationDialog({
                                confirmation: 'Approving this supplier permits new purchase orders once its required qualifications are current and verified.',
                                message: `${supplier.legal_name} approved.`,
                                path: `/api/procurement/suppliers/${supplier.id}/approve/`,
                                payload: { reason: 'Approved in HQ procurement workspace' },
                                record: supplier.legal_name,
                                submitLabel: 'Approve supplier',
                                title: 'Approve supplier',
                              }))} type="button">Approve</button>
                            ) : null}
                            {['APPROVED', 'ACTIVE'].includes(supplier.status) ? (
                              <button className="danger-link" onClick={() => onDialog({ kind: 'suspend-supplier', supplier })} type="button">Suspend</button>
                            ) : null}
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </ProcurementList>
          {pendingLicences.length > 0 ? (
            <details className="qualification-queue">
              <summary>Qualifications awaiting verification <b>{pendingLicences.length}</b></summary>
              <ProcurementList label="Search pending licences" list={qualifications}>
                {qualifications.rows.map((qualification) => (
                  <div className="qualification-row" key={qualification.id}>
                    <div>
                      <strong>{qualification.supplier_code} · {titleCase(qualification.qualification_type)}</strong>
                      <small>{qualification.licence_number} · expires {formatDate(qualification.expiry_date)}</small>
                    </div>
                    <button
                      className="business-action"
                      onClick={() => onDialog(confirmationDialog({
                        confirmation: 'Verification marks this supplier evidence as current and makes it eligible for procurement controls.',
                        message: `${qualification.licence_number} verified.`,
                        path: `/api/procurement/supplier-qualifications/${qualification.id}/verify/`,
                        payload: {},
                        record: `${qualification.supplier_code} · ${qualification.licence_number}`,
                        submitLabel: 'Verify qualification',
                        title: 'Verify supplier qualification',
                      }))}
                      type="button"
                    >
                      Verify
                    </button>
                  </div>
                ))}
              </ProcurementList>
            </details>
          ) : null}
        </>
      ) : <ProcurementEmpty icon="building" title="No suppliers registered" detail="Register a supplier, capture its licences, verify them, then approve the counterparty." />}
    </section>
  );
}

function RequisitionsTab({
  data,
  onDialog,
}: ProcurementTabProps) {
  const list = useLocalList(data.requisitions, (row) => [row.requisition_number, row.requesting_branch_name, row.justification, titleCase(row.status), titleCase(row.priority), ...row.lines.map((line) => line.sku_code)].join(' '));
  return (
    <section className="procurement-section">
      <ProcurementHeader action="New requisition" onAction={() => onDialog({ kind: 'requisition' })} title="Purchase requisitions" />
      {data.requisitions.length ? (
        <ProcurementList label="Search requisition, branch, SKU or status" list={list}>
          <div className="procurement-record-grid">
            {list.rows.map((requisition) => (
              <ProcurementRecord
                actions={
                  <>
                    <button type="button" onClick={() => onDialog({
                      kind: 'details', title: 'Requisition details', reference: requisition.requisition_number, status: requisition.status,
                      detail: requisition.justification, lines: requisition.lines.map((line) => ({
                        id: line.id, sku: line.sku_code, quantities: [['Requested', line.requested_quantity], ['Approved', line.approved_quantity], ['Outstanding', line.outstanding_quantity], ['Unit', line.purchase_unit]],
                      })),
                    })}>View details</button>
                    {requisition.status === 'DRAFT' ? <button onClick={() => onDialog(confirmationDialog({
                      confirmation: 'Submitting locks the demand request for review and starts the approval workflow.',
                      message: `${requisition.requisition_number} submitted.`,
                      path: `/api/procurement/requisitions/${requisition.id}/submit/`,
                      payload: {},
                      record: requisition.requisition_number,
                      submitLabel: 'Submit requisition',
                      title: 'Submit purchase requisition',
                    }))} type="button">Submit</button> : null}
                    {['SUBMITTED', 'UNDER_REVIEW'].includes(requisition.status) ? <button onClick={() => onDialog(confirmationDialog({
                      confirmation: 'Approval makes this demand available for purchasing. Confirm the quantities, priority and required-by date are correct.',
                      message: `${requisition.requisition_number} approved.`,
                      path: `/api/procurement/requisitions/${requisition.id}/approve/`,
                      payload: {},
                      record: requisition.requisition_number,
                      submitLabel: 'Approve requisition',
                      title: 'Approve purchase requisition',
                    }))} type="button">Approve</button> : null}
                  </>
                }
                detail={`${requisition.requesting_branch_name} · Needed ${formatDate(requisition.requested_delivery_date)}`}
                key={requisition.id}
                metrics={[
                  ['Priority', titleCase(requisition.priority)],
                  ['Lines', String(requisition.lines.length)],
                  ['Outstanding', String(requisition.lines.reduce((total, line) => total + line.outstanding_quantity, 0))],
                ]}
                reference={requisition.requisition_number}
                status={requisition.status}
                title={requisition.justification || `Internal demand for ${requisition.requesting_branch_name}`}
              />
            ))}
          </div>
        </ProcurementList>
      ) : <ProcurementEmpty icon="docs" title="No purchase requisitions" detail="Create internal demand with required-by dates and item quantities." />}
    </section>
  );
}

function OrdersTab({
  data,
  onDialog,
}: ProcurementTabProps) {
  const list = useLocalList(data.orders, (row) => [row.po_number, row.supplier_name, titleCase(row.status), ...row.lines.map((line) => line.sku_code)].join(' '));
  return (
    <section className="procurement-section">
      <ProcurementHeader action="Raise purchase order" onAction={() => onDialog({ kind: 'order' })} title="Purchase orders" />
      {data.orders.length ? (
        <ProcurementList label="Search purchase order, supplier, SKU or status" list={list}>
          <div className="procurement-record-grid">
            {list.rows.map((order) => (
              <ProcurementRecord
                actions={
                  <>
                    <button type="button" onClick={() => onDialog({
                      kind: 'details', title: 'Purchase order details', reference: order.po_number, status: order.status,
                      detail: order.supplier_name, lines: order.lines.map((line) => ({
                        id: line.id, sku: line.sku_code, quantities: [['Ordered', line.ordered_quantity], ['Received', line.received_quantity], ['Unit cost', formatMoney(line.unit_price, order.currency)], ['Line total', formatMoney(line.total_price, order.currency)]],
                      })),
                    })}>View details</button>
                    {order.status === 'DRAFT' ? <button onClick={() => onDialog(confirmationDialog({
                      confirmation: 'Approval commits this purchase order for supplier transmission. Check commercial terms and expected delivery first.',
                      message: `${order.po_number} approved.`,
                      path: `/api/procurement/purchase-orders/${order.id}/approve/`,
                      payload: {},
                      record: order.po_number,
                      submitLabel: 'Approve purchase order',
                      title: 'Approve purchase order',
                    }))} type="button">Approve</button> : null}
                    {order.status === 'APPROVED' ? <button onClick={() => onDialog(confirmationDialog({
                      confirmation: 'Sending records the supplier release. The order will enter the delivery and receiving workflow.',
                      message: `${order.po_number} released to supplier.`,
                      path: `/api/procurement/purchase-orders/${order.id}/send/`,
                      payload: {},
                      record: order.po_number,
                      submitLabel: 'Send to supplier',
                      title: 'Release purchase order',
                    }))} type="button">Send to supplier</button> : null}
                  </>
                }
                detail={`${order.supplier_name} · Expected ${formatDate(order.expected_delivery_date)}`}
                key={order.id}
                metrics={[
                  ['Gross', formatMoney(order.total_gross, order.currency)],
                  ['Lines', String(order.lines.length)],
                  ['Received', `${order.lines.reduce((total, line) => total + line.received_quantity, 0)}/${order.lines.reduce((total, line) => total + line.ordered_quantity, 0)}`],
                ]}
                reference={order.po_number}
                status={order.status}
                title={order.supplier_name}
              />
            ))}
          </div>
        </ProcurementList>
      ) : <ProcurementEmpty icon="store" title="No purchase orders" detail="Raise an order from approved demand or create a priced direct order." />}
    </section>
  );
}

function ReceivingTab({
  data,
  onDialog,
}: ProcurementTabProps) {
  const list = useLocalList(data.receipts, (row) => [row.grn_number, orderReference(data, row.purchase_order), row.delivery_note_number, titleCase(row.status), ...row.lines.map((line) => line.sku_code)].join(' '));
  return (
    <section className="procurement-section">
      <ProcurementHeader action="Open goods receipt" onAction={() => onDialog({ kind: 'receipt' })} title="Goods receipts" />
      {data.receipts.length ? (
        <ProcurementList label="Search goods receipt, order or delivery note" list={list}>
          <div className="procurement-table">
            <table role="table">
              <thead><tr role="row"><th scope="col" role="columnheader">Receipt</th><th scope="col" role="columnheader">Purchase order</th><th scope="col" role="columnheader">Delivery note</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Lines</th><th scope="col" role="columnheader">Actions</th></tr></thead>
              <tbody>
                {list.rows.map((receipt) => (
                  <tr role="row" key={receipt.id}>
                    <td role="cell" data-label="Receipt"><strong>{receipt.grn_number}</strong><small className="tenant-slug">{formatDateTime(receipt.arrival_time)}</small></td>
                    <td role="cell" data-label="Purchase order"><code>{orderReference(data, receipt.purchase_order)}</code></td>
                    <td role="cell" data-label="Delivery note">{receipt.delivery_note_number}</td>
                    <td role="cell" data-label="Status"><ProcurementStatus value={receipt.status} /></td>
                    <td role="cell" data-label="Lines">{receipt.lines.length}</td>
                    <td role="cell" data-label="Actions">
                      <div className="tenant-row-actions">
                        <button type="button" onClick={() => onDialog({
                          kind: 'details', title: 'Goods receipt details', reference: receipt.grn_number, status: receipt.status,
                          detail: [receipt.delivery_note_number, receipt.discrepancy_summary].filter(Boolean).join(' · '),
                          lines: receipt.lines.map((line) => ({
                            id: line.id, sku: line.sku_code,
                            quantities: [['Delivered', line.delivered_quantity], ['Accepted', line.accepted_quantity], ['Held', line.quarantined_quantity], ['Rejected', line.rejected_quantity]],
                          })),
                        })}>View details</button>
                        {!['ACCEPTED', 'CLOSED', 'CANCELLED'].includes(receipt.status) ? <button onClick={() => onDialog({ kind: 'receive-batch', receipt })} type="button">Receive batch</button> : null}
                        {!['ACCEPTED', 'CLOSED', 'CANCELLED'].includes(receipt.status) ? <button onClick={() => onDialog({ kind: 'inspection', receipt })} type="button">Inspect</button> : null}
                        {!['ACCEPTED', 'CLOSED', 'CANCELLED'].includes(receipt.status) ? <button onClick={() => onDialog(confirmationDialog({
                          confirmation: 'Closing freezes delivery capture and receipt totals. Inspect all received batches before confirming.',
                          message: `${receipt.grn_number} closed.`,
                          path: `/api/procurement/goods-receipts/${receipt.id}/close/`,
                          payload: {},
                          record: receipt.grn_number,
                          submitLabel: 'Close goods receipt',
                          title: 'Close goods receipt',
                        }))} type="button">Close</button> : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ProcurementList>
      ) : <ProcurementEmpty icon="inventory" title="No goods receipts" detail="Open a receipt against a sent purchase order when a delivery reaches the receiving bay." />}
    </section>
  );
}

function QualityTab({
  data,
  onDialog,
}: Pick<ProcurementTabProps, 'data' | 'onDialog'>) {
  const list = useLocalList(data.batches, (row) => [row.manufacturer_batch_number, row.sku_code, titleCase(row.quality_status), row.quality_decision?.reason].join(' '));
  return (
    <section className="procurement-section">
      <ProcurementHeader title="Quality release" />
      {data.batches.length ? (
        <ProcurementList label="Search batch, SKU or quality status" list={list}>
          <div className="procurement-table procurement-quality-table">
            <table role="table">
              <thead><tr role="row"><th scope="col" role="columnheader">Batch</th><th scope="col" role="columnheader">SKU</th><th scope="col" role="columnheader">Expiry</th><th scope="col" role="columnheader">Quantities</th><th scope="col" role="columnheader">Status</th><th scope="col" role="columnheader">Actions</th></tr></thead>
              <tbody>
                {list.rows.map((batch) => (
                  <tr role="row" key={batch.id}>
                    <td role="cell" data-label="Batch"><strong>{batch.manufacturer_batch_number}</strong></td>
                    <td role="cell" data-label="SKU"><code>{batch.sku_code}</code></td>
                    <td role="cell" data-label="Expiry">{batch.expiry_date ? formatDate(batch.expiry_date) : 'No expiry required'}</td>
                    <td role="cell" data-label="Quantities">
                      <dl className="procurement-batch-quantities">
                        <div><dt>Received</dt><dd>{batch.received_quantity}</dd></div>
                        <div><dt>Accepted</dt><dd>{batch.accepted_quantity}</dd></div>
                        <div><dt>Held</dt><dd>{batch.quarantined_quantity}</dd></div>
                      </dl>
                    </td>
                    <td role="cell" data-label="Status"><ProcurementStatus value={batch.quality_status} /></td>
                    <td role="cell" data-label="Actions">
                      <div className="tenant-row-actions">
                        {batch.accepted_quantity === 0 && <button type="button" onClick={() => onDialog({ kind: 'quarantine', batch })}>Record quarantine custody</button>}
                        {batch.quality_decision?.outcome !== 'REJECT' && ['PENDING_INSPECTION', 'QUARANTINED'].includes(batch.quality_status) &&
                          <button type="button" onClick={() => onDialog({ kind: 'quality-decision', batch })}>{batch.quality_decision ? 'Record reinspection' : 'Review quality'}</button>}
                        {batch.quality_status !== 'RELEASED' && batch.quality_decision?.outcome === 'APPROVE_FOR_RELEASE'
                          ? <button className="business-action" onClick={() => onDialog({ kind: 'release', batch })} type="button">Release to stock</button>
                          : <span className="muted-cell">{batch.quality_status === 'RELEASED' ? 'Posted' : 'Quality review required'}</span>}
                      </div>
                      {batch.quality_decision ? <details className="procurement-reasons">
                        <summary>{titleCase(batch.quality_decision.outcome)}</summary>
                        <p>{batch.quality_decision.reason}</p>
                      </details> : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </ProcurementList>
      ) : <ProcurementEmpty icon="shield" title="No received batches" detail="Batch and expiry records appear here after items are counted against a goods receipt." />}
    </section>
  );
}

function ReconciliationTab({
  data,
  onDialog,
}: ProcurementTabProps) {
  const [activeList, setActiveList] = useState<'returns' | 'matches'>('returns');
  const returns = useLocalList(data.returns, (row) => [
    row.return_number, row.reason, row.credit_reference, titleCase(row.status), ...row.lines.map((line) => line.sku_code),
  ].join(' '));
  const matches = useLocalList(data.matches, (row) => [
    row.invoice_reference, orderReference(data, row.purchase_order), titleCase(row.matching_status),
    data.receipts.find((receipt) => receipt.id === row.goods_receipt)?.grn_number,
  ].join(' '));
  return (
    <section className="procurement-section">
      <div className="reconciliation-head">
        <ProcurementHeader title="Returns and three-way matching" />
        <div>
          <button className="secondary-button" onClick={() => onDialog({ kind: 'return' })} type="button"><Icon name="refresh" /> New return</button>
          <button className="primary-button" onClick={() => onDialog({ kind: 'match' })} type="button"><Icon name="check" /> Match invoice</button>
        </div>
      </div>
      <div className="procurement-filters" role="group" aria-label="Reconciliation records">
        <button type="button" aria-pressed={activeList === 'returns'} onClick={() => setActiveList('returns')}>Supplier returns <b>{data.returns.length}</b></button>
        <button type="button" aria-pressed={activeList === 'matches'} onClick={() => setActiveList('matches')}>Invoice matches <b>{data.matches.length}</b></button>
      </div>
      {activeList === 'returns' ? <div className="procurement-reconciliation-list">
          {data.returns.length ? <ProcurementList label="Search returns" list={returns}>
            {returns.rows.map((item) => (
              <div className="reconciliation-row" key={item.id}>
                <div><code>{item.return_number}</code><strong>{item.reason}</strong><small>{item.lines.length} line(s) · Expected credit KES {item.expected_credit ?? "Not supplied"}{item.credit_reference ? ` · ${item.credit_reference}: KES ${item.credit_amount}` : ""}</small></div>
                <ProcurementStatus value={item.status} />
                <div className="tenant-row-actions">
                  {item.status === 'REQUESTED' ? <button onClick={() => onDialog(confirmationDialog({
                    confirmation: 'Approval authorises the return against the supplier and preserves the linked receipt evidence.',
                    message: `${item.return_number} approved.`,
                    path: `/api/procurement/supplier-returns/${item.id}/approve/`,
                    payload: {},
                    record: item.return_number,
                    submitLabel: 'Approve return',
                    title: 'Approve supplier return',
                  }))} type="button">Approve</button> : null}
                  {item.status === 'REQUESTED' ? <button type="button" onClick={() => onDialog({ kind: 'reject-return', item })}>Reject request</button> : null}
                  {item.status === 'DISPATCHED' ? <button type="button" onClick={() => onDialog({ kind: 'return-credit', item })}>Record supplier credit</button> : null}
                  {item.status === 'CREDIT_PENDING' ? <button type="button" onClick={() => onDialog(confirmationDialog({ title: 'Reconcile supplier credit', record: item.return_number,
                    confirmation: `Confirm supplier credit ${item.credit_reference} of KES ${item.credit_amount} against expected KES ${item.expected_credit}. ${item.credit_variance_reason || ''} A different authorized person must reconcile this note. This closes the return; it does not post a general-ledger journal.`,
                    path: `/api/procurement/supplier-returns/${item.id}/close-credit/`, payload: {}, submitLabel: 'Confirm reconciliation', message: 'Supplier return credit reconciled.' }))}>Reconcile credit</button> : null}
                  {item.status === 'APPROVED' ? <button onClick={() => onDialog(confirmationDialog({
                    confirmation: 'Dispatch records that the controlled return has left the receiving location.',
                    message: `${item.return_number} dispatched.`,
                    path: `/api/procurement/supplier-returns/${item.id}/dispatch/`,
                    payload: {},
                    record: item.return_number,
                    submitLabel: 'Dispatch return',
                    title: 'Dispatch supplier return',
                  }))} type="button">Dispatch</button> : null}
                </div>
              </div>
            ))}
          </ProcurementList> : <p className="muted-cell">No supplier returns.</p>}
        </div> : <div className="procurement-reconciliation-list">
          {data.matches.length ? <ProcurementList label="Search invoice matches" list={matches}>
            {matches.rows.map((item) => (
              <div className="reconciliation-row" key={item.id}>
                <div><code>{item.invoice_reference}</code><strong>{orderReference(data, item.purchase_order)}</strong><small>Price variance {formatMoney(item.price_variance)}</small></div>
                <ProcurementStatus value={item.matching_status} />
              </div>
            ))}
          </ProcurementList> : <p className="muted-cell">No supplier invoices matched.</p>}
        </div>}
    </section>
  );
}

interface ProcurementTabProps {
  readonly data: ProcurementData;
  readonly onDialog: (dialog: Exclude<DialogMode, null>) => void;
}

function ProcurementDetails({ dialog, onClose }: { readonly dialog: RecordDetails; readonly onClose: () => void }) {
  return createPortal(
    <IntakeModal className="procurement-dialog" title={dialog.title} onClose={onClose}>
      <div className="procurement-dialog-body procurement-doc-details" tabIndex={0} aria-label="Document lines" role="region">
        <div className="business-dialog-record">
          <strong>{dialog.reference}</strong>
          <ProcurementStatus value={dialog.status} />
        </div>
        {dialog.detail ? <p>{dialog.detail}</p> : null}
        {dialog.lines.length ? (
          <ul>
            {dialog.lines.map((line) => <li key={line.id}><strong>{line.sku}</strong>
              <dl>{line.quantities.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl>
            </li>)}
          </ul>
        ) : <p>No lines recorded.</p>}
      </div>
    </IntakeModal>, document.body);
}

function ProcurementDialog({
  csrfToken,
  data,
  dialog,
  onClose,
  onSaved,
  tenantId,
}: {
  readonly csrfToken: string;
  readonly data: ProcurementData;
  readonly dialog: CommandDialog;
  readonly onClose: () => void;
  readonly onSaved: (message: string) => void;
  readonly tenantId: string;
}) {
  const [values, setValues] = useState<Record<string, string>>(() => dialogDefaults(dialog, data));
  const [lines, setLines] = useState<readonly DraftLine[]>([emptyLine()]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const submitting = useRef(false);
  const message = useRef<HTMLParagraphElement>(null);
  const requisition = dialog.kind === 'order' ? data.requisitions.find((item) => item.id === values.originating_requisition) : undefined;
  const skus = supportsLines(dialog) && !requisition ? data.skus.map((item) => ({
    id: item.id,
    label: [item.sku_code, item.display_name, item.unit].filter(Boolean).join(' · '),
  })) : [];
  const skuById = new Map((requisition ? data.skus : []).map((item) => [item.id, item]));

  useEffect(() => {
    if (error) message.current?.focus();
  }, [error]);

  const setValue = (name: string, value: string) => {
    setValues((current) => {
      const next = { ...current, [name]: value };
      if (dialog.kind === 'return') {
        if (name === 'goods_receipt' || name === 'sku') next.batch = '';
        if (name === 'goods_receipt') next.source_location = '';
      }
      if (dialog.kind === 'match' && name === 'purchase_order') next.goods_receipt = '';
      return next;
    });
    if (dialog.kind === 'order' && name === 'originating_requisition') {
      const requisition = data.requisitions.find((item) => item.id === value);
      setLines(requisition?.lines.map((line) => ({
        id: crypto.randomUUID(),
        quantity: String(line.outstanding_quantity || line.requested_quantity),
        referenceId: line.id,
        requiresColdChain: false,
        unitCost: '',
      })) ?? [emptyLine()]);
    }
  };

  const updateLine = (id: string, patch: Partial<DraftLine>) => {
    setLines((current) => current.map((line) => line.id === id ? { ...line, ...patch } : line));
  };

  const submit = async (event: FormEvent) => {
    event.preventDefault();
    if (submitting.current) return;
    setError('');

    // Business Logic Validations
    if (dialog.kind === 'qualification') {
      if (values.effective_date && values.expiry_date && new Date(values.expiry_date) <= new Date(values.effective_date)) {
        setError('Licence expiry date must be after effective date.');
        return;
      }
    }

    if (dialog.kind === 'suspend-supplier') {
      if (!values.reason || values.reason.trim().length < 5) {
        setError('Suspension reason must be at least 5 characters long.');
        return;
      }
    }

    if (supportsLines(dialog)) {
      for (const [i, line] of lines.entries()) {
        if (!line.referenceId) {
          setError(`Line ${i + 1}: Please select a valid item SKU.`);
          return;
        }
        const qty = Number(line.quantity);
        if (Number.isNaN(qty) || qty <= 0) {
          setError(`Line ${i + 1}: Quantity must be greater than zero.`);
          return;
        }
        if (dialog.kind === 'order') {
          const cost = Number(line.unitCost);
          if (Number.isNaN(cost) || cost <= 0) {
            setError(`Line ${i + 1}: Unit cost must be a positive number greater than zero.`);
            return;
          }
        }
      }
    }

    submitting.current = true;
    setBusy(true);
    try {
      const { path, payload, message } = dialog.kind === 'confirm'
        ? dialog
        : dialogRequest(dialog, values, lines, data);
      await procurementCommand(path, payload, tenantId, csrfToken);
      onSaved(message);
    } catch (caught) {
      setError(caught instanceof HQApiError ? caught.message : 'The procurement record could not be saved.');
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  return createPortal(
    <IntakeModal className={`procurement-dialog${supportsLines(dialog) ? ' procurement-dialog-wide' : ''}`} title={dialogTitle(dialog)} busy={busy} onClose={onClose}>
      <form onSubmit={(event) => void submit(event)}>
        <div className="procurement-dialog-body">
          <fieldset className="procurement-dialog-fields" disabled={busy}>
            {dialog.kind === 'confirm' ? (
              <>
                <div className="business-dialog-record"><strong>{dialog.record}</strong></div>
                <p className="business-dialog-confirm"><Icon name="shield" /> {dialog.confirmation}</p>
              </>
            ) : <DialogFields data={data} dialog={dialog} setValue={setValue} values={values} />}
            {supportsLines(dialog) ? (
              <section className="procurement-line-editor" aria-label="Document lines">
                <div className="procurement-line-heading">
                  <h3>Document lines</h3>
                  <p>Use the item’s base unit for quantities and unit costs.</p>
                </div>
                {lines.map((line, index) => {
                  const requisitionLine = requisition?.lines.find((item) => item.id === line.referenceId);
                  const sku = requisitionLine ? skuById.get(requisitionLine.sku) : undefined;
                  const number = index + 1;
                  return (
                    <fieldset className="procurement-line" key={line.id}>
                      <legend>Line {number}</legend>
                      {requisition ? (
                        <div className="procurement-line-reference"><span>Item</span>
                          <strong>{requisitionLine?.sku_code}{sku ? ` · ${sku.display_name}` : ''}</strong>
                        </div>
                      ) : <ProcurementPicker label={`Item on line ${number}`} options={skus} value={line.referenceId}
                            onChange={(referenceId) => updateLine(line.id, { referenceId })} />}
                      <div className="procurement-line-amounts">
                        <label className="business-field"><span>Quantity</span>
                          <input aria-label={`Quantity on line ${number}`} min="1" onChange={(event) => updateLine(line.id, { quantity: event.target.value })} required type="number" value={line.quantity} />
                        </label>
                        {dialog.kind === 'order' ? <label className="business-field"><span>Unit cost</span>
                          <input aria-label={`Unit cost on line ${number}`} min="0.01" onChange={(event) => updateLine(line.id, { unitCost: event.target.value })} required step="0.01" type="number" value={line.unitCost} />
                        </label> : null}
                      </div>
                      {!requisition && lines.length > 1 ? <button className="secondary-button procurement-remove-line" aria-label={`Remove line ${number}`} onClick={() => setLines((current) => current.filter((item) => item.id !== line.id))} type="button">
                        <Icon name="close" />
                      </button> : null}
                    </fieldset>
                  );
                })}
                {!requisition ? <button className="secondary-button" onClick={() => setLines((current) => [...current, emptyLine()])} type="button"><Icon name="plus" /> Add line</button> : null}
              </section>
            ) : null}
          </fieldset>
        </div>
        <footer>
          {error ? <p className="business-dialog-error" ref={message} role="alert" tabIndex={-1}><Icon name="alert" /> {error}</p> : null}
          <div className="procurement-dialog-actions">
            <button className="secondary-button" disabled={busy} onClick={onClose} type="button">Cancel</button>
            <button className="primary-button" disabled={busy} type="submit">{busy ? 'Saving…' : dialogSubmitLabel(dialog)}</button>
          </div>
        </footer>
      </form>
    </IntakeModal>, document.body);
}

type ProcurementChoice = { readonly id: string; readonly label: string };

function ProcurementPicker({ label, onChange, options, value }: {
  readonly label: string;
  readonly onChange: (value: string) => void;
  readonly options: readonly ProcurementChoice[];
  readonly value: string;
}) {
  const labelId = useId();
  const list = useLocalList(options, (item) => item.label);
  const selected = options.find((option) => option.id === value);
  const visible = list.rows.some((option) => option.id === value) || !selected ? list.rows : [selected, ...list.rows];
  return (
    <div className="procurement-picker">
      {options.length > WORKSPACE_PAGE_SIZE ? <ListSearch label={`Find ${label.toLowerCase()} by name or SKU`} value={list.search} onChange={list.setSearch} /> : null}
      <label className="business-field"><span id={labelId}>{label}</span>
        <select aria-labelledby={labelId} onChange={(event) => onChange(event.target.value)} required value={value}>
          <option value="">{list.count ? 'Select an item' : 'No matching items'}</option>
          {visible.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      </label>
      <ListPagination count={list.count} page={list.page} onPage={list.setPage} />
    </div>
  );
}

function DialogFields({
  data,
  dialog,
  setValue,
  values,
}: {
  readonly data: ProcurementData;
  readonly dialog: CommandDialog;
  readonly setValue: (name: string, value: string) => void;
  readonly values: Record<string, string>;
}) {
  const field = (
    name: string,
    label: string,
    options?: readonly { readonly id: string; readonly label: string }[],
    type = 'text',
    required = true,
  ) => (
    <label className="business-field">
      <span>{label}{!required && <small>Optional</small>}</span>
      {options ? (
        <select onChange={(event) => setValue(name, event.target.value)} required={required} value={values[name] ?? ''}>
          <option value="">{options.length ? `Select ${label.toLowerCase()}` : 'No options available'}</option>
          {options.map((option) => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select>
      ) : (
        <input onChange={(event) => setValue(name, event.target.value)} required={required} step={type === 'number' ? 'any' : undefined} type={type} value={values[name] ?? ''} />
      )}
    </label>
  );

  if (dialog.kind === 'confirm') return null;

  if (dialog.kind === 'supplier') return <>
    {field('supplier_code', 'Supplier code')}
    {field('legal_name', 'Legal name')}
    <div className="tenant-form-grid">{field('contact_email', 'Contact email', undefined, 'email', false)}{field('contact_phone', 'Contact phone', undefined, 'text', false)}</div>
    <div className="tenant-form-grid">
      {field('risk_category', 'Risk category', ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'].map((id) => ({ id, label: titleCase(id) })))}
      {field('payment_terms', 'Payment terms')}
    </div>
  </>;

  if (dialog.kind === 'qualification') return <>
    <div className="business-dialog-record"><div><code>{dialog.supplier.supplier_code}</code><strong>{dialog.supplier.legal_name}</strong></div></div>
    {field('qualification_type', 'Qualification', qualificationOptions)}
    {field('licence_number', 'Licence number')}
    {field('issuing_authority', 'Issuing authority')}
    <div className="tenant-form-grid">{field('effective_date', 'Effective date', undefined, 'date')}{field('expiry_date', 'Expiry date', undefined, 'date')}</div>
    {field('document_reference', 'Document reference', undefined, 'text', false)}
  </>;

  if (dialog.kind === 'suspend-supplier') return <>
    <p className="business-dialog-confirm"><Icon name="alert" /> This stops new purchase orders without removing commercial history.</p>
    <label className="business-field"><span>Suspension reason</span><textarea onChange={(event) => setValue('reason', event.target.value)} required value={values.reason ?? ''} /></label>
  </>;

  if (dialog.kind === 'requisition') return <>
    {field('requesting_branch', 'Requesting branch', locationOptions(data))}
    <div className="tenant-form-grid">{field('requested_delivery_date', 'Required by', undefined, 'date')}{field('priority', 'Priority', ['LOW', 'NORMAL', 'HIGH', 'URGENT'].map((id) => ({ id, label: titleCase(id) })))}</div>
    <label className="business-field"><span>Business justification</span><textarea onChange={(event) => setValue('justification', event.target.value)} required value={values.justification ?? ''} /></label>
  </>;

  if (dialog.kind === 'order') return <>
    {field('supplier', 'Approved supplier', data.suppliers.filter((item) => ['APPROVED', 'ACTIVE'].includes(item.status)).map((item) => ({ id: item.id, label: `${item.supplier_code} · ${item.legal_name}` })))}
    {field('originating_requisition', 'Approved requisition', data.requisitions.filter((item) => item.status === 'APPROVED' || item.status === 'PARTIALLY_ORDERED').map((item) => ({ id: item.id, label: item.requisition_number })), 'text', false)}
    <div className="tenant-form-grid">{field('ordering_branch', 'Ordering branch', locationOptions(data))}{field('expected_delivery_date', 'Expected delivery', undefined, 'date')}</div>
  </>;

  if (dialog.kind === 'receipt') return <>
    {field('purchase_order', 'Sent purchase order', data.orders.filter((item) => ['SENT', 'PARTIALLY_RECEIVED'].includes(item.status)).map((item) => ({ id: item.id, label: `${item.po_number} · ${item.supplier_name}` })))}
    {field('receiving_branch', 'Receiving branch', locationOptions(data))}
    {field('delivery_note_number', 'Supplier delivery note')}
  </>;

  if (dialog.kind === 'receive-batch') {
    const order = data.orders.find((item) => item.id === dialog.receipt.purchase_order);
    return <>
      {field('po_line', 'Purchase-order line', order?.lines.map((line) => ({ id: line.id, label: `${line.sku_code} · ${line.received_quantity}/${line.ordered_quantity} received` })) ?? [])}
      {field('manufacturer_batch_number', 'Manufacturer batch / internal custody lot')}
      <div className="tenant-form-grid">{field('manufacture_date', 'Manufacture date', undefined, 'date', false)}{field('expiry_date', 'Expiry date', undefined, 'date', data.skus.find((sku) => sku.id === order?.lines.find((line) => line.id === values.po_line)?.sku)?.expiry_tracking_required !== false)}</div>
      {field('received_quantity', 'Quantity received (base units)', undefined, 'number')}
    </>;
  }

  if (dialog.kind === 'inspection') return <>
    {field('decision', 'Inspection decision', ['QUARANTINE', 'REJECT', 'HOLD_FOR_INVESTIGATION', 'DESTROY'].map((id) => ({ id, label: titleCase(id) })))}
    <label className="business-field"><span>Inspection reason</span><textarea onChange={(event) => setValue('reason', event.target.value)} required value={values.reason ?? ''} /></label>
    <label className="business-checkbox"><input checked={values.temperature_excursion === 'true'} onChange={(event) => setValue('temperature_excursion', String(event.target.checked))} type="checkbox" /> Temperature excursion observed</label>
  </>;

  if (dialog.kind === 'quarantine') return <>
    <p>Record the actual received quantity in tracked quarantine before quality release or supplier return.</p>
    {field('inventory_location', 'Quarantine custody', data.inventoryLocations.filter((item) => item.status === 'ACTIVE' && item.quarantine_capability && item.branch === data.receipts.find((receipt) => receipt.lines.some((line) => line.id === dialog.batch.grn_line))?.receiving_branch).map((item) => ({ id: item.id, label: item.name })))}
    {field('reason', 'Physical custody evidence')}
  </>;

  if (dialog.kind === 'quality-decision') return <>
    <p>Inspect {dialog.batch.sku_code} · {dialog.batch.manufacturer_batch_number}. The reviewer must be independent of the receiver. Recording a decision does not move stock.</p>
    {field('outcome', 'Quality outcome', ['APPROVE_FOR_RELEASE', 'HOLD_FOR_REVIEW', 'REJECT', 'DAMAGE_HOLD', 'TEMPERATURE_EXCURSION', 'DOCUMENTATION_HOLD', 'NEAR_EXPIRY_HOLD'].map((id) => ({ id, label: titleCase(id) })))}
    {field('reason', 'Physical inspection and decision evidence')}
    {field('evidence_reference', 'Document / inspection reference', undefined, 'text', Boolean(dialog.batch.quality_decision))}
  </>;

  if (dialog.kind === 'release') return <>
    <div className="business-dialog-record"><div><code>{dialog.batch.sku_code}</code><strong>{dialog.batch.manufacturer_batch_number}</strong></div><ProcurementStatus value={dialog.batch.quality_status} /></div>
    {field('inventory_location', 'Destination inventory location', data.inventoryLocations.filter((item) => item.status === 'ACTIVE' && !item.quarantine_capability && !['QUARANTINE', 'DAMAGED', 'EXPIRED', 'RETURNS'].includes(item.location_type) && item.branch === data.receipts.find((receipt) => receipt.lines.some((line) => line.id === dialog.batch.grn_line))?.receiving_branch).map((item) => ({ id: item.id, label: `${item.name} · ${titleCase(item.location_type)}` })))}
    {field('quantity', 'Release quantity', undefined, 'number')}
    <label className="business-field"><span>Release rationale</span><textarea onChange={(event) => setValue('reason', event.target.value)} required value={values.reason ?? ''} /></label>
  </>;

  if (dialog.kind === 'reject-return') return <><p>Reject {dialog.item.return_number} before dispatch. Original evidence remains auditable. Corrected receipt/custody details can then be submitted as a new request.</p>{field('reason', 'Rejection reason')}</>;
  if (dialog.kind === 'return-credit') return <>
    <p>Return {dialog.item.return_number} · expected KES {dialog.item.expected_credit ?? 'Not supplied'}. Record the supplier's actual credit note; independent reconciliation follows.</p>
    {field('amount', 'Actual supplier credit (KES)', undefined, 'number')}
    {field('reference', 'Supplier credit-note reference')}
    <label className="business-field"><span>Variance reason or evidence <small>Optional</small></span><textarea value={values.variance_reason ?? ''} onChange={(event) => setValue('variance_reason', event.target.value)} /></label>
  </>;
  if (dialog.kind === 'return') return <>
    {field('goods_receipt', 'Goods receipt', data.receipts.map((item) => ({ id: item.id, label: `${item.grn_number} · ${item.delivery_note_number}` })))}
    {field('return_number', 'Return reference')}
    {field('return_category', 'Return category', [{ id: 'QUALITY_REJECTION', label: 'Quality rejection / held stock' }, { id: 'RECALL', label: 'Supplier recall' }, { id: 'COMMERCIAL', label: 'Agreed commercial return' }])}
    <ProcurementPicker label="Item SKU" onChange={(value) => setValue('sku', value)} options={skuOptions(data)} value={values.sku ?? ''} />
    {field('quantity', 'Return quantity', undefined, 'number')}
    {field('expected_credit', 'Expected supplier credit (KES)', undefined, 'number')}
    {field('batch', 'Actual received batch', data.batches.filter((batch) => batch.sku === values.sku && Boolean(data.receipts.find((receipt) => receipt.id === values.goods_receipt)?.lines.some((line) => line.id === batch.grn_line))).map((batch) => ({ id: batch.id, label: batch.manufacturer_batch_number })))}
    {field('source_location', 'Physical source custody', data.inventoryLocations.filter((location) => location.status === 'ACTIVE' && location.branch === data.receipts.find((receipt) => receipt.id === values.goods_receipt)?.receiving_branch).map((location) => ({ id: location.id, label: location.name })))}
    <label className="business-field"><span>Return reason</span><textarea onChange={(event) => setValue('reason', event.target.value)} required value={values.reason ?? ''} /></label>
  </>;

  return <>
    {field('purchase_order', 'Purchase order', data.orders.map((item) => ({ id: item.id, label: item.po_number })))}
    {field('goods_receipt', 'Goods receipt', data.receipts.filter((item) => item.purchase_order === values.purchase_order).map((item) => ({ id: item.id, label: item.grn_number })))}
    {field('invoice_reference', 'Supplier invoice')}
    {field('invoice_amount', 'Invoice amount', undefined, 'number')}
  </>;
}

function dialogRequest(
  dialog: CommandDialog,
  values: Record<string, string>,
  lines: readonly DraftLine[],
  data: ProcurementData,
): { readonly message: string; readonly path: string; readonly payload: unknown } {
  if (dialog.kind === 'supplier') return {
    message: `${values.legal_name} registered as a prospective supplier.`,
    path: '/api/procurement/suppliers/',
    payload: { ...values, default_currency: 'KES' },
  };
  if (dialog.kind === 'qualification') return {
    message: `Qualification captured for ${dialog.supplier.legal_name}.`,
    path: '/api/procurement/supplier-qualifications/',
    payload: { ...values, supplier: dialog.supplier.id },
  };
  if (dialog.kind === 'suspend-supplier') return {
    message: `${dialog.supplier.legal_name} suspended.`,
    path: `/api/procurement/suppliers/${dialog.supplier.id}/suspend/`,
    payload: { reason: values.reason },
  };
  if (dialog.kind === 'requisition') return {
    message: 'Purchase requisition created in draft.',
    path: '/api/procurement/requisitions/',
    payload: {
      ...values,
      lines: lines.map((line) => ({
        purchase_unit: data.skus.find((item) => item.id === line.referenceId)?.unit ?? 'pack',
        requested_quantity: Number(line.quantity),
        sku: line.referenceId,
      })),
    },
  };
  if (dialog.kind === 'order') return {
    message: 'Purchase order created in draft.',
    path: '/api/procurement/purchase-orders/',
    payload: {
      currency: 'KES',
      expected_delivery_date: values.expected_delivery_date,
      lines: lines.map((line) => values.originating_requisition ? {
        quantity: Number(line.quantity),
        requisition_line: line.referenceId,
        requires_cold_chain: line.requiresColdChain,
        unit_cost: line.unitCost,
      } : {
        quantity: Number(line.quantity),
        requires_cold_chain: line.requiresColdChain,
        sku: line.referenceId,
        unit_cost: line.unitCost,
      }),
      ordering_branch: values.ordering_branch,
      originating_requisition: values.originating_requisition || null,
      supplier: values.supplier,
    },
  };
  if (dialog.kind === 'receipt') return {
    message: 'Goods receipt opened at the receiving bay.',
    path: '/api/procurement/goods-receipts/',
    payload: values,
  };
  if (dialog.kind === 'receive-batch') return {
    message: `Batch ${values.manufacturer_batch_number} captured in quarantine.`,
    path: `/api/procurement/goods-receipts/${dialog.receipt.id}/receive-batch/`,
    payload: { ...values, manufacture_date: values.manufacture_date || null, expiry_date: values.expiry_date || null, received_quantity: Number(values.received_quantity) },
  };
  if (dialog.kind === 'inspection') return {
    message: `Inspection recorded for ${dialog.receipt.grn_number}.`,
    path: `/api/procurement/goods-receipts/${dialog.receipt.id}/inspect/`,
    payload: { ...values, temperature_excursion: values.temperature_excursion === 'true' },
  };
  if (dialog.kind === 'quarantine') return { message: 'Physical receipt recorded in quarantine custody.', path: `/api/procurement/received-batches/${dialog.batch.id}/quarantine-stock/`, payload: values };
  if (dialog.kind === 'quality-decision') return { message: 'Independent quality decision recorded. Release is a separate step.', path: `/api/procurement/received-batches/${dialog.batch.id}/quality-decision/`, payload: { ...values, ...(dialog.batch.quality_decision?.id ? { supersedes_id: dialog.batch.quality_decision.id } : {}) } };
  if (dialog.kind === 'release') return {
    message: `Batch ${dialog.batch.manufacturer_batch_number} released and posted to inventory.`,
    path: `/api/procurement/received-batches/${dialog.batch.id}/release/`,
    payload: { ...values, quantity: Number(values.quantity) },
  };
  if (dialog.kind === 'reject-return') return { message: 'Supplier return request rejected.', path: `/api/procurement/supplier-returns/${dialog.item.id}/reject/`, payload: values };
  if (dialog.kind === 'return-credit') return { message: 'Supplier credit recorded for independent reconciliation.', path: `/api/procurement/supplier-returns/${dialog.item.id}/record-credit/`, payload: values };
  if (dialog.kind === 'return') return {
    message: `Supplier return ${values.return_number} requested.`,
    path: '/api/procurement/supplier-returns/',
    payload: {
      goods_receipt: values.goods_receipt,
      expected_credit: values.expected_credit,
      return_category: values.return_category,
      lines: [{ quantity: Number(values.quantity), sku: values.sku, batch: values.batch, source_location: values.source_location }],
      reason: values.reason,
      return_number: values.return_number,
    },
  };
  const receipt = data.receipts.find((item) => item.id === values.goods_receipt);
  if (receipt && receipt.purchase_order !== values.purchase_order) {
    throw new HQApiError(400, 'The selected goods receipt does not belong to the selected purchase order.');
  }
  return {
    message: `Invoice ${values.invoice_reference} matched against the purchase order and receipt.`,
    path: '/api/procurement/matching/',
    payload: { ...values, invoice_amount: values.invoice_amount },
  };
}

function dialogDefaults(dialog: CommandDialog, data: ProcurementData): Record<string, string> {
  const today = new Date().toISOString().slice(0, 10);
  const future = new Date(Date.now() + 7 * 86_400_000).toISOString().slice(0, 10);
  if (dialog.kind === 'confirm') return {};
  if (dialog.kind === 'supplier') return { contact_email: '', contact_phone: '', legal_name: '', payment_terms: 'NET30', risk_category: 'MEDIUM', supplier_code: '' };
  if (dialog.kind === 'qualification') return { document_reference: '', effective_date: today, expiry_date: '', issuing_authority: '', licence_number: '', qualification_type: 'BUSINESS_REGISTRATION' };
  if (dialog.kind === 'suspend-supplier') return { reason: '' };
  if (dialog.kind === 'requisition') return { justification: '', priority: 'NORMAL', requested_delivery_date: future, requesting_branch: data.locations[0]?.id ?? '' };
  if (dialog.kind === 'order') return { expected_delivery_date: future, ordering_branch: data.locations[0]?.id ?? '', originating_requisition: '', supplier: data.suppliers.find((item) => ['APPROVED', 'ACTIVE'].includes(item.status))?.id ?? '' };
  if (dialog.kind === 'receipt') return { delivery_note_number: '', purchase_order: data.orders.find((item) => ['SENT', 'PARTIALLY_RECEIVED'].includes(item.status))?.id ?? '', receiving_branch: data.locations[0]?.id ?? '' };
  if (dialog.kind === 'receive-batch') return { idempotency_key: crypto.randomUUID(), expiry_date: '', manufacture_date: '', manufacturer_batch_number: '', po_line: data.orders.find((item) => item.id === dialog.receipt.purchase_order)?.lines[0]?.id ?? '', received_quantity: '' };
  if (dialog.kind === 'inspection') return { decision: 'QUARANTINE', reason: '', temperature_excursion: 'false' };
  if (dialog.kind === 'quarantine') return { inventory_location: '', reason: '' };
  if (dialog.kind === 'quality-decision') return { outcome: 'HOLD_FOR_REVIEW', reason: '', evidence_reference: '' };
  if (dialog.kind === 'release') return { idempotency_key: crypto.randomUUID(), inventory_location: '', quantity: String(dialog.batch.quarantined_quantity || dialog.batch.received_quantity), reason: '' };
  if (dialog.kind === 'reject-return') return { reason: '' };
  if (dialog.kind === 'return-credit') return { amount: '', reference: '', variance_reason: '' };
  if (dialog.kind === 'return') return { return_category: 'QUALITY_REJECTION', expected_credit: '', batch: '', source_location: '', goods_receipt: data.receipts[0]?.id ?? '', quantity: '', reason: '', return_number: `RET-${Date.now().toString().slice(-8)}`, sku: data.skus[0]?.id ?? '' };
  return { goods_receipt: data.receipts[0]?.id ?? '', invoice_amount: '', invoice_reference: '', purchase_order: data.receipts[0]?.purchase_order ?? data.orders[0]?.id ?? '' };
}

function dialogTitle(dialog: CommandDialog): string {
  if (dialog.kind === 'confirm') return dialog.title;
  return {
    inspection: 'Record receiving inspection',
    match: 'Run three-way match',
    order: 'Raise purchase order',
    qualification: 'Capture supplier qualification',
    receipt: 'Open goods receipt',
    reconciliation: 'Reconcile procurement',
    release: 'Release batch to inventory',
    'quality-decision': 'Independent batch quality review',
    quarantine: 'Record quarantine custody',
    requisition: 'Create purchase requisition',
    return: 'Request supplier return',
    'return-credit': 'Record supplier credit',
    'reject-return': 'Reject supplier return',
    'receive-batch': 'Receive batch and expiry',
    supplier: 'Register supplier',
    'suspend-supplier': 'Suspend supplier',
  }[dialog.kind] ?? 'Procurement action';
}

function dialogSubmitLabel(dialog: CommandDialog): string {
  if (dialog.kind === 'confirm') return dialog.submitLabel;
  return {
    supplier: 'Register supplier',
    qualification: 'Save licence',
    'suspend-supplier': 'Suspend supplier',
    requisition: 'Save requisition',
    order: 'Save purchase order',
    receipt: 'Open goods receipt',
    'receive-batch': 'Receive batch',
    inspection: 'Record inspection',
    release: 'Release to inventory',
    'quality-decision': 'Save quality decision',
    quarantine: 'Record custody',
    return: 'Request return',
    'return-credit': 'Save supplier credit',
    'reject-return': 'Reject return',
    match: 'Run match',
  }[dialog.kind];
}

function supportsLines(dialog: CommandDialog): boolean {
  return dialog.kind === 'requisition' || dialog.kind === 'order';
}

function confirmationDialog({
  confirmation,
  message,
  path,
  payload,
  record,
  submitLabel,
  title,
}: Omit<Extract<DialogMode, { readonly kind: 'confirm' }>, 'kind'>): Extract<DialogMode, { readonly kind: 'confirm' }> {
  return {
    confirmation,
    kind: 'confirm',
    message,
    path,
    payload,
    record,
    submitLabel,
    title,
  };
}

function emptyLine(): DraftLine {
  return {
    id: crypto.randomUUID(),
    quantity: '',
    referenceId: '',
    requiresColdChain: false,
    unitCost: '',
  };
}

function ProcurementHeader({
  action,
  onAction,
  title,
}: {
  readonly action?: string;
  readonly onAction?: () => void;
  readonly title: string;
}) {
  return (
    <div className="procurement-section-head">
      <h2>{title}</h2>
      {action && onAction ? <button className="primary-button" onClick={onAction} type="button"><Icon name="plus" /> {action}</button> : null}
    </div>
  );
}

function ProcurementMetric({ icon, label, onActivate, value }: {
  readonly icon: IconName;
  readonly label: string;
  readonly onActivate: () => void;
  readonly value: number | undefined;
}) {
  return (
    <button className="procurement-metric" onClick={onActivate} type="button">
      <span className="procurement-metric-icon"><Icon name={icon} /></span>
      <span><span>{label}</span><strong>{value?.toLocaleString() ?? '—'}</strong></span>
      <Icon className="procurement-metric-arrow" name="chevron" />
    </button>
  );
}

function ProcurementList({ label, list, children }: {
  readonly label: string;
  readonly list: ReturnType<typeof useLocalList<unknown>>;
  readonly children: ReactNode;
}) {
  return (
    <div className="procurement-list">
      <div className="procurement-list-tools">
        <ListSearch label={label} value={list.search} onChange={list.setSearch} />
        <span className="procurement-list-count" aria-live="polite">
          {list.count.toLocaleString()} {list.count === 1 ? 'record' : 'records'}
        </span>
      </div>
      {list.count ? children : (
        <div className="procurement-no-results">
          <p>No records match your search.</p>
          <button className="secondary-button" onClick={() => list.setSearch('')} type="button">Clear search</button>
        </div>
      )}
      <ListPagination count={list.count} page={list.page} onPage={list.setPage} />
    </div>
  );
}

function ProcurementRecord({
  actions,
  detail,
  metrics,
  reference,
  status,
  title,
}: {
  readonly actions: ReactNode;
  readonly detail: string;
  readonly metrics: readonly (readonly [string, string])[];
  readonly reference: string;
  readonly status: string;
  readonly title: string;
}) {
  return (
    <article className="procurement-record">
      <header><code>{reference}</code><ProcurementStatus value={status} /></header>
      <div><h3>{title}</h3><p>{detail}</p><dl>{metrics.map(([label, value]) => <div key={label}><dt>{label}</dt><dd>{value}</dd></div>)}</dl></div>
      <footer><div className="tenant-row-actions">{actions}</div></footer>
    </article>
  );
}

function ProcurementStatus({ value }: { readonly value: string }) {
  const positive = ['ACTIVE', 'APPROVED', 'ACCEPTED', 'RELEASED', 'MATCHED', 'VERIFIED', 'FULLY_RECEIVED', 'CLOSED'];
  const danger = ['SUSPENDED', 'REJECTED', 'DISQUALIFIED', 'DESTROYED', 'VARIANCE_FLAGGED', 'CANCELLED'];
  const tone = positive.includes(value) ? 'active' : danger.includes(value) ? 'suspended' : 'warning';
  return <span className={`status-badge status-${tone}`}><i /> {titleCase(value)}</span>;
}

function ProcurementEmpty({
  detail,
  icon,
  title,
}: {
  readonly detail: string;
  readonly icon: 'building' | 'docs' | 'inventory' | 'shield' | 'store';
  readonly title: string;
}) {
  return <div className="procurement-empty"><Icon name={icon} /><h3>{title}</h3><p>{detail}</p></div>;
}

function tabCount(tab: ProcurementTab, data: ProcurementData | null): number {
  if (!data) return 0;
  if (tab === 'suppliers') return data.suppliers.length;
  if (tab === 'requisitions') return data.requisitions.length;
  if (tab === 'orders') return data.orders.length;
  if (tab === 'receiving') return data.receipts.length;
  if (tab === 'quality') return data.batches.length;
  return data.returns.length + data.matches.length;
}

function locationOptions(data: ProcurementData) {
  return data.locations.filter((item) => item.status === 'ACTIVE').map((item) => ({
    id: item.id,
    label: `${item.code ?? ''} · ${item.name}`,
  }));
}

function skuOptions(data: ProcurementData) {
  return data.skus.filter((item) => item.status === 'ACTIVE').map((item) => ({
    id: item.id,
    label: `${item.sku_code} · ${item.display_name}`,
  }));
}

const qualificationOptions = [
  'BUSINESS_REGISTRATION',
  'TAX_COMPLIANCE',
  'WHOLESALE_DEALER_LICENCE',
  'GDP_CERTIFICATE',
  'QUALITY_AGREEMENT',
  'COLD_CHAIN_AUTHORIZATION',
  'CONTROLLED_DRUG_LICENCE',
].map((id) => ({ id, label: titleCase(id) }));

function orderReference(data: ProcurementData, orderId: string): string {
  return data.orders.find((item) => item.id === orderId)?.po_number ?? orderId;
}

function titleCase(value: string): string {
  return value.toLowerCase().replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase());
}

function formatDate(value: string): string {
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium' }).format(new Date(`${value}T00:00:00`));
}

function formatDateTime(value: string): string {
  return new Intl.DateTimeFormat('en-KE', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value));
}
