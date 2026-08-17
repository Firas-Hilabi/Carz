const numberCache = new Map<string, Intl.NumberFormat>();

function numberFormatter(locale: string, options?: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = `${locale}:${JSON.stringify(options ?? {})}`;
  let formatter = numberCache.get(key);
  if (!formatter) {
    formatter = new Intl.NumberFormat(locale, options);
    numberCache.set(key, formatter);
  }
  return formatter;
}

export function formatAmount(locale: string, amount: number | null | undefined): string {
  if (amount === null || amount === undefined) return '—';
  return numberFormatter(locale, { maximumFractionDigits: 0 }).format(amount);
}

export function formatNumber(locale: string, value: number | null | undefined): string {
  if (value === null || value === undefined) return '—';
  return numberFormatter(locale).format(value);
}

export function formatPercent(locale: string, ratio: number | null | undefined): string {
  if (ratio === null || ratio === undefined) return '—';
  return numberFormatter(locale, { style: 'percent', maximumFractionDigits: 0 }).format(ratio);
}

export function formatSeconds(locale: string, ms: number): string {
  return `${numberFormatter(locale, {
    minimumFractionDigits: 1,
    maximumFractionDigits: 1,
  }).format(ms / 1000)}s`;
}

export function formatDateTime(locale: string, iso: string): string {
  return new Date(iso).toLocaleString(locale, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDate(locale: string, iso: string): string {
  if (!iso) return '—';
  const date = new Date(`${iso}T00:00:00`);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString(locale, { dateStyle: 'long' });
}

export function maskNationalId(last4: string | null | undefined): string {
  if (!last4) return '—';
  return `•••• •••• ${last4}`;
}

export function toIsoDate(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function fromIsoDate(value: string): Date | undefined {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return undefined;
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? undefined : date;
}

export const EMPLOYMENT_VALUES = [
  'employed_private',
  'employed_government',
  'self_employed',
  'retired',
  'student',
  'unemployed',
] as const;
