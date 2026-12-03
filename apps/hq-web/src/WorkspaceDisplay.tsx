export function StatusBadge({ value, tone = statusTone(value) }: { readonly value: string; readonly tone?: 'active' | 'suspended' | 'warning' }) {
  return <span className={`status-badge status-${tone}`}><i /> {titleCase(value)}</span>;
}

export function formatDateTime(value: string | null) {
  if (!value) return '—';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-KE', {
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    month: 'short',
    year: 'numeric',
  }).format(date);
}

function statusTone(value: string) {
  const status = value.toUpperCase();
  if (['ACTIVE', 'APPROVED', 'CLEAN', 'COMPLETED', 'DELIVERED', 'PASSED', 'PROCESSED', 'SUCCESS', 'VALID', 'VERIFIED'].includes(status)) return 'active';
  if (['BLOCKED', 'CRITICAL', 'FAILED', 'HIGH', 'INVALID', 'RECALLED', 'REJECTED', 'SUSPENDED'].includes(status)) return 'suspended';
  return 'warning';
}

export function titleCase(value: string | number) {
  return String(value).replace(/[_-]+/g, ' ').toLowerCase().replace(/(^|\s)\S/g, (letter) => letter.toUpperCase());
}
