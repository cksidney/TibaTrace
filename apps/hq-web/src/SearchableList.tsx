import { useEffect, useState } from 'react';
import type { ReactNode } from 'react';
import { loadPricingSkuChoices, WORKSPACE_PAGE_SIZE } from './api.js';
import type { WorkspacePage, WorkspacePageQuery } from './api.js';
import { Icon } from './icons.js';

type WorkspacePageLoader<Row> = (
  tenantId: string, query: WorkspacePageQuery, signal: AbortSignal,
) => Promise<WorkspacePage<Row>>;

export function useWorkspacePage<Row>(
  loader: WorkspacePageLoader<Row>, tenantId: string, scope = '', refresh = 0,
) {
  const [search, setSearchText] = useState('');
  const [page, setPage] = useState(1);
  const [retry, setRetry] = useState(0);
  const term = search.trim();
  const key = JSON.stringify([tenantId, scope, term, page, refresh, retry]);
  const [last, setLast] = useState<{
    readonly key: string;
    readonly term: string;
    readonly scope: string;
    readonly data: WorkspacePage<Row> | null;
  }>();

  useEffect(() => {
    const controller = new AbortController();
    const fetchPage = () => {
      loader(tenantId, { page, search: term, scope }, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) setLast({ key, term, scope, data });
        })
        .catch(() => {
          if (!controller.signal.aborted) setLast({ key, term, scope, data: null });
        });
    };
    const timer = term ? window.setTimeout(fetchPage, 200) : undefined;
    if (timer === undefined) fetchPage();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
      controller.abort();
    };
  }, [loader, tenantId, term, scope, key, page]);

  return {
    search,
    page,
    data: last?.key === key ? last.data : undefined,
    count: last?.term === term && last.scope === scope ? last.data?.count : undefined,
    setPage,
    setSearch: (value: string) => { setSearchText(value); setPage(1); },
    retry: () => setRetry((value) => value + 1),
  };
}

export function ListPagination({ page, count, onPage }: {
  readonly page: number;
  readonly count?: number | undefined;
  readonly onPage: (page: number) => void;
}) {
  const pageCount = count === undefined ? undefined : Math.max(1, Math.ceil(count / WORKSPACE_PAGE_SIZE));
  if (page === 1 && (pageCount === undefined || pageCount === 1)) return null;

  return (
    <nav className="pricing-pagination" aria-label="List pages">
      <span aria-live="polite">
        {count !== undefined && count > 0
          ? `${(page - 1) * WORKSPACE_PAGE_SIZE + 1}–${Math.min(page * WORKSPACE_PAGE_SIZE, count)} of ${count}`
          : `Page ${page}`}
      </span>
      <div>
        <button className="secondary-button" type="button" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
        <button className="secondary-button" type="button" disabled={pageCount === undefined || page >= pageCount} onClick={() => onPage(page + 1)}>Next</button>
      </div>
    </nav>
  );
}

export function ListSearch({ label, value, onChange }: {
  readonly label: string;
  readonly value: string;
  readonly onChange: (value: string) => void;
}) {
  return (
    <label className="pricing-entry-search">
      <Icon name="search" />
      <input aria-label={label} onChange={(event) => onChange(event.target.value)} placeholder={label} type="search" value={value} />
    </label>
  );
}

export function useLocalList<Row>(rows: readonly Row[], searchText: (row: Row) => string) {
  const [search, setTerm] = useState('');
  const [requestedPage, setPage] = useState(1);
  const term = search.trim().toLowerCase();
  const filtered = term ? rows.filter((row) => searchText(row).toLowerCase().includes(term)) : rows;
  const page = Math.min(requestedPage, Math.max(1, Math.ceil(filtered.length / WORKSPACE_PAGE_SIZE)));
  const offset = (page - 1) * WORKSPACE_PAGE_SIZE;
  return {
    search, page, setPage, count: filtered.length,
    rows: filtered.slice(offset, offset + WORKSPACE_PAGE_SIZE),
    setSearch: (value: string) => { setTerm(value); setPage(1); },
  };
}

export function LocalSearchTable<Row>({
  actions, columns, empty, label, rows, rowKey, searchText, renderRow,
}: {
  readonly actions?: ReactNode;
  readonly columns: readonly string[];
  readonly empty: string;
  readonly label: string;
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly searchText: (row: Row) => string;
  readonly renderRow: (row: Row) => ReactNode;
}) {
  const list = useLocalList(rows, searchText);
  const search = <ListSearch label={`Search ${label.toLowerCase()}`} value={list.search} onChange={list.setSearch} />;
  return (
    <div className="pricing-list">
      {actions ? <div className="pricing-list-tools">{search}{actions}</div> : search}
      {list.rows.length ? <ListTable columns={columns} label={label} rows={list.rows} rowKey={rowKey} renderRow={renderRow} /> :
        <p className="pricing-message" role="status">{list.search.trim() ? 'No results match your search.' : empty}</p>}
      <ListPagination count={list.count} onPage={list.setPage} page={list.page} />
    </div>
  );
}

export function ListTable<Row>({ columns, label, renderRow, rowKey, rows }: {
  readonly columns: readonly string[];
  readonly label: string;
  readonly rows: readonly Row[];
  readonly rowKey: (row: Row) => string;
  readonly renderRow: (row: Row) => ReactNode;
}) {
  return (
    <div className="table-scroll pricing-entry-scroll" tabIndex={0} role="region" aria-label={label}>
      <table className="pricing-entry-table">
        <thead><tr>{columns.map((column) => <th key={column} scope="col">{column}</th>)}</tr></thead>
        <tbody>{rows.map((row) => <tr key={rowKey(row)}>{renderRow(row)}</tr>)}</tbody>
      </table>
    </div>
  );
}

export function SearchableList<Row extends { readonly id: string }>({
  columns, empty, label, loader, refresh = 0, renderRow, scope = '', searchLabel, tenantId,
}: {
  readonly columns: readonly string[];
  readonly empty: string;
  readonly label: string;
  readonly loader: WorkspacePageLoader<Row>;
  readonly refresh?: number;
  readonly renderRow: (row: Row) => ReactNode;
  readonly scope?: string;
  readonly searchLabel: string;
  readonly tenantId: string;
}) {
  const list = useWorkspacePage(loader, tenantId, scope, refresh);
  return (
    <div className="pricing-list">
      <div className="pricing-list-tools">
        <ListSearch label={searchLabel} value={list.search} onChange={list.setSearch} />
        {list.count !== undefined ? <span className="muted-cell">{list.count} {list.count === 1 ? 'result' : 'results'}</span> : null}
      </div>
      {list.data === null ? (
        <div className="pricing-load-error" role="alert">
          <span>Could not load {label.toLowerCase()}.</span>
          <button className="secondary-button" onClick={list.retry} type="button">Try again</button>
        </div>
      ) : list.data === undefined ? (
        <p className="pricing-message" role="status">Loading {label.toLowerCase()}…</p>
      ) : list.data.rows.length ? (
        <ListTable columns={columns} label={label} rows={list.data.rows} rowKey={(row) => row.id} renderRow={renderRow} />
      ) : <p className="pricing-message" role="status">{list.search.trim() ? 'No results match your search.' : empty}</p>}
      <ListPagination count={list.count} onPage={list.setPage} page={list.page} />
    </div>
  );
}

export function PricingSkuPicker({ tenantId, value, valueKey, saleableOnly = false, selectedLabel, onChange }: {
  readonly tenantId: string;
  readonly value: string;
  readonly valueKey: 'id' | 'sku_code';
  readonly saleableOnly?: boolean;
  readonly selectedLabel?: string;
  readonly onChange: (value: string, label: string) => void;
}) {
  const list = useWorkspacePage(loadPricingSkuChoices, tenantId, saleableOnly ? 'true' : '');
  const [currentLabel, setCurrentLabel] = useState('');
  const choices = list.data?.rows ?? [];
  return (
    <div className="pricing-sku-picker">
      <label className="business-field">
        <span>Find an item</span>
        <input aria-label="Find an item" onChange={(event) => list.setSearch(event.target.value)} placeholder="Name, SKU or barcode" type="search" value={list.search} />
      </label>
      {list.data === null ? (
        <label className="business-field">
          <span>{valueKey === 'id' ? 'SKU ID' : 'SKU code'}</span>
          <input onChange={(event) => {
            setCurrentLabel('');
            onChange(event.target.value, '');
          }} pattern={valueKey === 'id' ? '[0-9a-fA-F]{8}(-[0-9a-fA-F]{4}){3}-[0-9a-fA-F]{12}' : undefined} required value={value} />
        </label>
      ) : (
        <label className="business-field">
          <span>Item</span>
          <select aria-label="Item" disabled={!choices.length && !value} onChange={(event) => {
            const selected = choices.find((sku) => sku[valueKey] === event.target.value);
            const label = selected ? `${selected.display_name} · ${selected.sku_code}` : '';
            setCurrentLabel(label);
            onChange(event.target.value, label);
          }} required value={value}>
            <option value="">{list.data === undefined ? 'Loading items…' : choices.length ? 'Select an item' : 'No matching items'}</option>
            {value && !choices.some((sku) => sku[valueKey] === value) ? <option value={value}>{selectedLabel || currentLabel || value}</option> : null}
            {choices.map((sku) => <option key={sku.id} value={sku[valueKey]}>{sku.display_name} · {sku.sku_code}</option>)}
          </select>
        </label>
      )}
      {list.data === null ? <div className="pricing-load-error" role="alert">Item search could not load.<button className="secondary-button" type="button" onClick={list.retry}>Try again</button></div> : null}
      <ListPagination count={list.count} onPage={list.setPage} page={list.page} />
    </div>
  );
}
