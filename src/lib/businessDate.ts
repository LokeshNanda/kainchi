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
