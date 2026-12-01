const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

/** Local calendar date of the device. Never use toISOString(): it is UTC. */
export function localToday(now: Date): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/** Calendar arithmetic on local date parts; never new Date('YYYY-MM-DD') (that is UTC midnight). */
export function addDays(date: string, n: number): string {
  const [y, m, d] = date.split('-').map(Number);
  return localToday(new Date(y, m - 1, d + n));
}

export function isValidDate(date: string): boolean {
  return DATE_RE.test(date) && addDays(date, 0) === date;
}
