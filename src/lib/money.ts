// All amounts are stored as whole paise.

/** "₹100" for whole rupees, "₹100.50" otherwise, with Indian digit grouping ("₹1,20,000"). */
export function formatRupees(paise: number): string {
  const rupees = paise / 100;
  const decimals = Number.isInteger(rupees) ? 0 : 2;
  return (
    '₹' + rupees.toLocaleString('en-IN', { minimumFractionDigits: decimals, maximumFractionDigits: decimals })
  );
}

/** Parses a rupee amount typed by a person. Returns null if it is not a valid, non-negative amount. */
export function parseRupees(text: string): number | null {
  const trimmed = text.trim();
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return null;
  return Math.round(parseFloat(trimmed) * 100);
}
