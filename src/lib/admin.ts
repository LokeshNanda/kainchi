import type { License } from './license';
import { supabase } from './supabase';

/** One salon as the admin page sees it. Deliberately no bills, income or staff. */
export interface AdminSalon extends License {
  id: string;
  ownerEmail: string;
  notes: string;
  /** The owner has signed in and finished setup. Their email is fixed from then on. */
  setUp: boolean;
  createdAt: string;
  lastActivityAt: string | null;
}

export interface AdminPerson {
  id: string;
  email: string;
  isAdmin: boolean;
  createdAt: string;
  lastSignInAt: string | null;
}

export interface AdminOverview {
  salons: AdminSalon[];
  people: AdminPerson[];
  /** Emails made admin that have not signed in yet. */
  pendingAdmins: string[];
}

export interface LicenseInput {
  /** Null to register a new salon. */
  id: string | null;
  ownerEmail: string;
  salonName: string;
  plan: 'trial' | 'paid';
  validUntil: string | null;
  suspended: boolean;
  notes: string;
}

/** Errors the database functions raise, in words an admin can act on. */
const MESSAGES: Record<string, string> = {
  not_admin: 'This account is not an admin.',
  invalid_input: 'Check the email and the salon name.',
  email_in_use: 'This email already has a salon. One email runs one salon.',
  not_found: 'This salon no longer exists. Refresh the page.',
  last_admin: 'This is the only admin. Make someone else an admin first.',
};

function fail(error: { message: string }): never {
  throw new Error(MESSAGES[error.message] ?? error.message);
}

export async function fetchOverview(): Promise<AdminOverview> {
  const { data, error } = await supabase!.rpc('admin_overview');
  if (error) fail(error);
  return data as AdminOverview;
}

export async function saveLicense(input: LicenseInput): Promise<void> {
  const { error } = await supabase!.rpc('admin_save_license', {
    p_id: input.id,
    p_owner_email: input.ownerEmail,
    p_salon_name: input.salonName,
    p_plan: input.plan,
    p_valid_until: input.validUntil,
    p_suspended: input.suspended,
    p_notes: input.notes,
  });
  if (error) fail(error);
}

export async function setAdmin(email: string, isAdmin: boolean): Promise<void> {
  const { error } = await supabase!.rpc('admin_set_admin', { p_email: email, p_is_admin: isAdmin });
  if (error) fail(error);
}
