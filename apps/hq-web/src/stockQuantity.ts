export function formatStockQuantity(value: string | null | undefined): string {
  if (value == null) return '';
  return value.replace(/(\.\d*?)0+$/, '$1').replace(/\.$/, '');
}
