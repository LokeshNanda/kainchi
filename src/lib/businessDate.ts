/**
 * The business day an entry belongs to, as "YYYY-MM-DD" in local time.
 * Entries made before the cutoff (for example 04:00) count toward the
 * previous day, so a shop open past midnight still closes one day.
 */
export function businessDate(now: Date, cutoff: string): string {
  const [h, m] = cutoff.split(':').map(Number);
  const d = new Date(now);
  if (d.getHours() * 60 + d.getMinutes() < h * 60 + m) {
    d.setDate(d.getDate() - 1);
  }
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${mm}-${dd}`;
}

/** Moves a "YYYY-MM-DD" date by a number of days. */
export function shiftDate(date: string, days: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const shifted = new Date(y, m - 1, d + days);
  const mm = String(shifted.getMonth() + 1).padStart(2, '0');
  const dd = String(shifted.getDate()).padStart(2, '0');
  return `${shifted.getFullYear()}-${mm}-${dd}`;
}

/** A "YYYY-MM-DD" date as a local Date, for display. */
export function toLocalDate(date: string): Date {
  const [y, m, d] = date.split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Every date from `from` to `to` inclusive, as "YYYY-MM-DD". */
export function datesBetween(from: string, to: string): string[] {
  const dates: string[] = [];
  for (let d = from; d <= to; d = shiftDate(d, 1)) dates.push(d);
  return dates;
}

/** The first day of the month that `date` falls in. */
export function monthStart(date: string): string {
  return date.slice(0, 8) + '01';
}
