// Display-only helpers. Authoritative money arithmetic is done by PostgreSQL (numeric).
const fmtCache = new Map<string, Intl.NumberFormat>();
export function formatMoney(value: number | null | undefined, currency = 'INR', opts?: { compact?: boolean; signed?: boolean }): string {
  const v = Number(value ?? 0);
  const key = `${currency}|${opts?.compact ? 'c' : 'n'}|${Number.isInteger(v)}`;
  let f = fmtCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-IN', {
      style: 'currency', currency, notation: opts?.compact ? 'compact' : 'standard',
      minimumFractionDigits: Number.isInteger(v) || opts?.compact ? 0 : 2, maximumFractionDigits: opts?.compact ? 1 : 2,
    });
    fmtCache.set(key, f);
  }
  const s = f.format(Math.abs(v));
  return v < 0 ? `-${s}` : opts?.signed && v > 0 ? `+${s}` : s;
}

// Dates are 'YYYY-MM-DD' strings; never pass them through Date() timezone conversion.
export function ymd(d: string): [number, number, number] { const [y, m, day] = d.slice(0, 10).split('-').map(Number); return [y, m, day]; }
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTHS_LONG = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export function formatDate(d: string | null | undefined): string { if (!d) return ''; const [y, m, day] = ymd(d); return `${day} ${MONTHS[m - 1]} ${y}`; }
export function formatDateShort(d: string): string { const [, m, day] = ymd(d); return `${day} ${MONTHS[m - 1]}`; }
export function monthLabel(d: string, long = true): string { const [y, m] = ymd(d); return `${(long ? MONTHS_LONG : MONTHS)[m - 1]} ${y}`; }
export function monthStart(d: string): string { const [y, m] = ymd(d); return `${y}-${String(m).padStart(2, '0')}-01`; }
export function addMonths(d: string, n: number): string { const [y, m] = ymd(d); const t = y * 12 + (m - 1) + n; return `${Math.floor(t / 12)}-${String((t % 12) + 1).padStart(2, '0')}-01`; }
export function todayIn(tz: string): string {
  try { return new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date()); }
  catch { return new Date().toISOString().slice(0, 10); }
}
export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  return d.toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', hour12: true });
}
export function timeAgo(iso: string): string {
  const s = Math.max(0, (Date.now() - new Date(iso).getTime()) / 1000);
  if (s < 60) return 'just now'; if (s < 3600) return `${Math.floor(s / 60)}m ago`;
  if (s < 86400) return `${Math.floor(s / 3600)}h ago`; if (s < 604800) return `${Math.floor(s / 86400)}d ago`;
  return formatDateTime(iso);
}
export function initials(name: string): string { return name.split(/\s+/).filter(Boolean).slice(0, 2).map((w) => w[0]?.toUpperCase()).join('') || '?'; }
export function percent(part: number, whole: number): number { return whole > 0 ? Math.min(100, Math.round((part / whole) * 100)) : 0; }
export function uuid(): string { return crypto.randomUUID(); }
