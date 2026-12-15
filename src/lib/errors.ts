export function isNetworkError(e: unknown): boolean {
  const msg = String((e as { message?: string })?.message ?? e ?? '');
  return /failed to fetch|networkerror|network request failed|load failed|fetch failed|timeout/i.test(msg) || (typeof navigator !== 'undefined' && !navigator.onLine);
}

export function errorMessage(e: unknown): string {
  if (isNetworkError(e)) return 'Cannot reach the server. Check your internet connection and try again.';
  const err = e as { message?: string; code?: string; details?: string };
  const m = err?.message ?? 'Something went wrong';
  if (err?.code === '42501' && /row-level security/i.test(m)) return 'You do not have permission to do that.';
  if (err?.code === '23505') return 'That already exists.';
  if (err?.code === 'PGRST202') return 'The database is out of date. Apply the latest migrations.';
  if (/JWT expired|invalid jwt/i.test(m)) return 'Your session expired. Please sign in again.';
  return m;
}
