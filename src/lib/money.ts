// All amounts are stored as whole paise.

/** "₹100" for whole rupees, "₹100.50" otherwise. */
export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  return '₹' + (Number.isInteger(rupees) ? rupees.toString() : rupees.toFixed(2));
}

/** Parses a rupee amount typed by a person. Returns null if it is not a valid, non-negative amount. */
export function parseRupees(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(parseFloat(trimmed) * 100);
}
