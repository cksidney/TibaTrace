import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { loadPosDeviceHealth, loadPosRegisters, loadSystemHealth, probeEndpointHeartbeat } from './api.js';
import type { HQOverview } from './api.js';
import { Icon } from './icons.js';
import { IntakeModal } from './IntakeModal.js';
import { ListPagination, ListSearch, useLocalList } from './SearchableList.js';
import { formatDateTime, titleCase } from './WorkspaceDisplay.js';

const tenantEndpoints = [
  ['Medicine catalogue API', '/api/medicines/government-catalogue/?page_size=1'],
  ['Pricing API', '/api/pricing/books/?page_size=1'],
  ['Register API', '/api/pos/shift/registers/?page_size=1'],
  ['Insurance claims API', '/api/insurance/claims/?page_size=1'],
] as const;
const pollMs = 60_000;
const offlineAfterMs = 5 * 60_000;

type Node = {
  readonly id: string;
  readonly title: string;
  readonly group: 'services' | 'devices';
  readonly status: string;
  readonly detail: string;
  readonly checkedAt: string;
};
type StatusSnapshot = {
  readonly nodes: readonly Node[];
  readonly failed: readonly string[];
};

export function OverviewTelemetry({ overview, onClose }: { readonly overview: HQOverview; readonly onClose: () => void }) {
  const [snapshot, setSnapshot] = useState<StatusSnapshot>();
  const [refreshing, setRefreshing] = useState(false);
  const [revision, setRevision] = useState(0);
  const [filter, setFilter] = useState<'all' | Node['group']>('all');
  const active = useRef<AbortController | null>(null);
  const tenantId = overview.tenant_id;

  useEffect(() => {
    const refresh = async () => {
      active.current?.abort();
      const controller = new AbortController();
      active.current = controller;
      const { signal } = controller;
      setRefreshing(true);

      const [core, services, devices, registers] = await Promise.allSettled([
        loadSystemHealth(signal),
        Promise.all((tenantId ? tenantEndpoints : []).map(async ([title, endpoint]): Promise<Node> => {
          const check = await probeEndpointHeartbeat(endpoint, signal);
          const restricted = check.statusCode === 401 || check.statusCode === 403;
          return { id: endpoint, title, group: 'services', status: restricted ? 'Access restricted' : titleCase(check.status),
            detail: check.statusCode === null ? 'No HTTP response' : `HTTP ${check.statusCode} · ${check.latencyMs} ms`, checkedAt: check.checkedAt };
        })),
        tenantId ? loadPosDeviceHealth(signal) : Promise.resolve([]),
        tenantId ? loadPosRegisters(tenantId, signal) : Promise.resolve([]),
      ]);
      if (signal.aborted) return;
      const time = Date.now();
      const health = core.status === 'fulfilled' ? core.value : 'unreachable';
      const healthStatus = health === 'live' ? 'Online' : health === 'degraded' ? 'Degraded' : 'Unreachable';
      const api: Node = { id: 'core', title: 'TibaTrace API', group: 'services', status: healthStatus,
        detail: 'Application health check', checkedAt: new Date(time).toISOString() };
      const registerByDevice = new Map(registers.status === 'fulfilled' ? registers.value.filter((row) => row.device_id).map((row) => [row.device_id, row]) : []);
      const deviceNodes: readonly Node[] = devices.status === 'fulfilled' ? devices.value.map((device): Node => {
        const register = registerByDevice.get(device.device_id);
        const seen = Date.parse(device.last_heartbeat);
        const status = !Number.isFinite(seen) || time - seen > offlineAfterMs || device.status === 'OFFLINE' ? 'Offline'
          : device.status !== 'OK' ? 'Degraded' : register?.state === 'LOCKED' ? 'Standby' : 'Online';
        return { id: device.id, title: register ? `${register.code} · ${register.name}` : device.device_id, group: 'devices', status,
          detail: `Printer ${titleCase(device.printer_paper_level)} · Scanner ${device.scanner_connected ? 'connected' : 'disconnected'}`,
          checkedAt: device.last_heartbeat };
      }) : [];
      setSnapshot({
        nodes: [api, ...(services.status === 'fulfilled' ? services.value : []), ...deviceNodes],
        failed: [services.status === 'rejected' ? 'tenant API checks' : '', devices.status === 'rejected' ? 'device heartbeats' : '',
          registers.status === 'rejected' ? 'register labels' : ''].filter(Boolean),
      });
      setRefreshing(false);
    };
    void refresh();
    const timer = window.setInterval(() => void refresh(), pollMs);
    return () => { window.clearInterval(timer); active.current?.abort(); };
  }, [tenantId, revision]);

  const nodes = snapshot?.nodes.filter((node) => filter === 'all' || filter === node.group) ?? [];
  const list = useLocalList(nodes, (node) => `${node.title} ${node.status} ${node.detail}`);
  const setGroup = (group: 'all' | Node['group']) => { setFilter(group); list.setPage(1); };
  return createPortal(<IntakeModal title="Service and device status" icon="activity" className="overview-dialog"
    description={overview.tenant_name} initialFocus="heading" onClose={onClose}>
    <div className="overview-dialog-body">
      {!tenantId ? <p className="overview-work-description">Select a tenant workspace to review its till heartbeats and API checks.</p> : null}
      <div className="overview-list-controls">
        <ListSearch label="Find a service or device" value={list.search} onChange={list.setSearch} />
        {tenantId ? <label className="overview-filter"><span>Show</span><select value={filter} onChange={(event) => setGroup(event.target.value as typeof filter)}>
          <option value="all">All checks</option><option value="services">Services</option><option value="devices">Till devices</option>
        </select></label> : null}
      </div>
      {snapshot?.failed.length ? <p className="overview-dialog-error" role="alert">Could not read {snapshot.failed.join(', ')}.</p> : null}
      {list.rows.length ? <ul className="overview-dialog-list">{list.rows.map((node) => (
        <li className="overview-work-row" key={node.id}>
          <div><strong>{node.title}</strong><small>{node.detail}</small></div>
          <div><span className="overview-health" data-state={node.status}>{node.status}</span>
            <time dateTime={node.checkedAt}>{node.checkedAt ? formatDateTime(node.checkedAt) : 'No heartbeat'}</time></div>
        </li>
      ))}</ul> : <p className="overview-state" role="status">{refreshing ? 'Checking status…' : list.search.trim() ? 'No results match your search.' : 'No device heartbeats are available.'}</p>}
      <ListPagination count={list.count} page={list.page} onPage={list.setPage} />
    </div>
    <footer className="overview-dialog-footer"><button className="secondary-button" type="button" disabled={refreshing} onClick={() => setRevision((value) => value + 1)}>
      <Icon name="refresh" /> {refreshing ? 'Checking…' : 'Check now'}
    </button></footer>
  </IntakeModal>, document.body);
}
