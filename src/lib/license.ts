/** What an admin granted this owner: which plan, and until when. */
export interface License {
  salonName: string;
  plan: 'trial' | 'paid';
  /** The last day the plan is valid, "YYYY-MM-DD". Null means no end date. */
  validUntil: string | null;
  suspended: boolean;
}

export interface Account {
  email: string;
  isAdmin: boolean;
  /** Null when no admin has registered this email for a salon. */
  license: License | null;
}

/** A salon stays usable for this many days after its plan ends. Must match license_status in supabase/schema.sql. */
export const GRACE_DAYS = 3;

/** A warning starts showing this many days before the plan ends. */
export const WARN_DAYS = 7;

export type LicenseState =
  | { kind: 'ok' }
  /** Still valid, ending soon. daysLeft is 0 on the last day. */
  | { kind: 'ending'; daysLeft: number }
  /** Ended, still usable. daysLeft counts the grace days remaining, 0 on the last one. */
  | { kind: 'grace'; daysLeft: number }
  | { kind: 'expired' }
  | { kind: 'suspended' };

function dayNumber(date: string): number {
  const [y, m, d] = date.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86_400_000);
}

/**
 * Where a licence stands on a given day ("YYYY-MM-DD"). The server applies
 * the same rule. This copy lets a phone that is offline still stop at expiry.
 */
export function licenseState(license: License, today: string): LicenseState {
  if (license.suspended) return { kind: 'suspended' };
  if (license.validUntil === null) return { kind: 'ok' };
  const left = dayNumber(license.validUntil) - dayNumber(today);
  if (left > WARN_DAYS) return { kind: 'ok' };
  if (left >= 0) return { kind: 'ending', daysLeft: left };
  if (left >= -GRACE_DAYS) return { kind: 'grace', daysLeft: GRACE_DAYS + left };
  return { kind: 'expired' };
}

/** True while the salon may be used at all. */
export function isUsable(state: LicenseState): boolean {
  return state.kind !== 'expired' && state.kind !== 'suspended';
}

/** Today's calendar date on this device, "YYYY-MM-DD". */
export function localToday(now: Date = new Date()): string {
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  const dd = String(now.getDate()).padStart(2, '0');
  return `${now.getFullYear()}-${mm}-${dd}`;
}
