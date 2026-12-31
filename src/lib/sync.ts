import { useSyncExternalStore } from 'react';
import { db, remoteWrite, setLocalChangeListener, SYNCED_TABLES, type SyncedTable } from '../db';
import { isUsable, licenseState, localToday, type Account } from './license';
import { signInProblem } from './signInProblem';
import { supabase } from './supabase';

/**
 * Two-way sync between this device and the server.
 *
 * The device is always the place the app reads and writes. When the owner is
 * signed in, sync pushes rows marked dirty and pulls rows the server changed
 * since the last pull. A row with unsent local changes is never overwritten
 * by a pull: the local change is pushed and wins.
 */

interface TableSpec {
  remote: string;
  /** Local field names. The server column is the snake_case form. Must match supabase/schema.sql. */
  fields: string[];
  /** Local rows of this table carry a syncedAt stamp. */
  stamped: boolean;
}

const SPECS: Record<SyncedTable, TableSpec> = {
  salon: {
    remote: 'salons',
    fields: [
      'id', 'name', 'language', 'dayCutoffTime', 'entryMode', 'allowPriceOverride', 'defaultCommissionType',
      'defaultCommissionValue', 'ownerPinSalt', 'ownerPinHash', 'avgServiceMinutes', 'publicSlug',
      'showPricesOnLink', 'createdAt',
    ],
    stamped: false,
  },
  staff: {
    remote: 'staff',
    fields: [
      'id', 'salonId', 'name', 'pinSalt', 'pinHash', 'commissionType', 'commissionValue', 'salaryPaise',
      'sortOrder', 'active', 'createdAt', 'isOwner', 'awayDate',
    ],
    stamped: false,
  },
  services: {
    remote: 'services',
    fields: [
      'id', 'salonId', 'name', 'nameHi', 'pricePaise', 'sortOrder', 'active', 'commissionTypeOverride',
      'commissionValueOverride', 'durationMinutes', 'learnedMinutes', 'learnedSamples', 'fixedDuration',
    ],
    stamped: false,
  },
  bills: {
    remote: 'bills',
    fields: [
      'id', 'salonId', 'staffId', 'deviceId', 'businessDate', 'createdAt', 'paymentMode', 'totalPaise',
      'commissionPaise', 'priceOverridden', 'customerPhone', 'status', 'replacesBillId', 'cancelledBy',
      'cancelReason', 'cancelledAt', 'items',
    ],
    stamped: true,
  },
  dayCloses: {
    remote: 'day_closes',
    fields: [
      'id', 'salonId', 'businessDate', 'expectedCashPaise', 'countedCashPaise', 'upiTotalPaise', 'note',
      'closedAt', 'reopenedAt',
    ],
    stamped: true,
  },
  queueEntries: {
    remote: 'queue_entries',
    fields: [
      'id', 'salonId', 'businessDate', 'token', 'name', 'phone', 'preferredStaffId', 'status', 'joinedAt',
      'staffId', 'startedAt', 'finishedAt', 'billId', 'serviceIds', 'missedAt',
    ],
    stamped: true,
  },
};

/** Fields the app treats as "missing" and not as null. */
const OPTIONAL_FIELDS = new Set([
  'ownerPinSalt', 'ownerPinHash', 'avgServiceMinutes', 'publicSlug', 'showPricesOnLink', 'durationMinutes',
  'learnedMinutes', 'learnedSamples', 'serviceIds', 'fixedDuration', 'isOwner', 'awayDate', 'missedAt',
]);

const PAGE = 500;
const SYNC_EVERY_MS = 30_000;
const PUSH_DELAY_MS = 1500;

type Row = Record<string, unknown>;

const snake = (field: string) => field.replace(/[A-Z]/g, (c) => `_${c.toLowerCase()}`);

/** A local row as the server stores it. Every column is present, so a batch has uniform keys. */
export function toRemote(table: SyncedTable, row: Row): Row {
  const out: Row = {};
  for (const field of SPECS[table].fields) out[snake(field)] = row[field] ?? null;
  return out;
}

/** A server row as the device stores it, marked clean. */
export function fromRemote(table: SyncedTable, remote: Row): Row {
  const out: Row = { dirty: 0 };
  for (const field of SPECS[table].fields) {
    let value = remote[snake(field)] ?? null;
    if (value === null && OPTIONAL_FIELDS.has(field)) continue;
    // Postgres prints timestamps its own way. The app sorts and compares them as ISO strings.
    if (typeof value === 'string' && field.endsWith('At')) value = new Date(value).toISOString();
    out[field] = value;
  }
  if (SPECS[table].stamped) out.syncedAt = new Date(remote.updated_at as string).toISOString();
  return out;
}

// ------------------------------------------------------------------ status

export interface SyncStatus {
  /** This build has server settings at all. */
  available: boolean;
  /** The signed-in owner's email, or null when signed out. */
  email: string | null;
  state: 'idle' | 'syncing' | 'error';
  /** Rows changed on this device that the server has not received. */
  pending: number;
  lastSyncedAt: string | null;
  error: string | null;
  /**
   * Role and licence of the signed-in owner, as last heard from the server.
   * Kept across restarts so the licence still applies with no network.
   * Null until the server has answered once on this device.
   */
  account: Account | null;
  /** A sync has finished, well or badly, since the app started or the owner signed in. */
  ready: boolean;
}

const ACCOUNT_KEY = 'kainchi.account';

function savedAccount(): Account | null {
  try {
    return JSON.parse(localStorage.getItem(ACCOUNT_KEY) ?? 'null') as Account | null;
  } catch {
    return null;
  }
}

/** Who is signed in, whether they are an admin, and their licence. */
export async function fetchAccount(): Promise<Account> {
  const { data, error } = await supabase!.rpc('my_account');
  if (error) throw new Error(error.message);
  return data as Account;
}

let status: SyncStatus = {
  available: supabase !== null,
  email: null,
  state: 'idle',
  pending: 0,
  lastSyncedAt: localStorage.getItem('kainchi.sync.last'),
  error: null,
  account: savedAccount(),
  ready: false,
};
const listeners = new Set<() => void>();

function setStatus(patch: Partial<SyncStatus>): void {
  status = { ...status, ...patch };
  for (const listener of listeners) listener();
}

export function useSyncStatus(): SyncStatus {
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => status,
  );
}

async function countPending(): Promise<number> {
  const counts = await Promise.all(SYNCED_TABLES.map((name) => db.table(name).where('dirty').equals(1).count()));
  return counts.reduce((sum, n) => sum + n, 0);
}

// -------------------------------------------------------------- push, pull

const cursorKey = (table: SyncedTable) => `kainchi.sync.cursor.${table}`;

async function push(table: SyncedTable): Promise<void> {
  const spec = SPECS[table];
  const rows: Row[] = await db.table(table).where('dirty').equals(1).toArray();
  for (let i = 0; i < rows.length; i += PAGE) {
    const batch = rows.slice(i, i + PAGE);
    const sent = batch.map((row) => toRemote(table, row));
    const { error } = await supabase!.from(spec.remote).upsert(sent);
    if (error) throw new Error(`${spec.remote}: ${error.message}`);

    const syncedAt = new Date().toISOString();
    await remoteWrite([table], async () => {
      for (let j = 0; j < batch.length; j++) {
        const current: Row | undefined = await db.table(table).get(batch[j].id as string);
        // A row edited while the request was in flight stays dirty and goes in the next push.
        if (!current || JSON.stringify(toRemote(table, current)) !== JSON.stringify(sent[j])) continue;
        await db.table(table).update(current.id as string, spec.stamped ? { dirty: 0, syncedAt } : { dirty: 0 });
      }
    });
  }
}

async function applyRemote(table: SyncedTable, remoteRows: Row[]): Promise<void> {
  if (remoteRows.length === 0) return;
  await remoteWrite([table], async () => {
    for (const remote of remoteRows) {
      const local: Row | undefined = await db.table(table).get(remote.id as string);
      if (local?.dirty === 1) continue;
      await db.table(table).put(fromRemote(table, remote));
    }
  });
}

async function pull(table: SyncedTable, salonId: string): Promise<void> {
  const spec = SPECS[table];
  // "At or after" the last stamp seen, so rows sharing that stamp are never skipped.
  const since = localStorage.getItem(cursorKey(table)) ?? '1970-01-01T00:00:00Z';
  let newest = since;
  for (let from = 0; ; from += PAGE) {
    const { data, error } = await supabase!
      .from(spec.remote)
      .select('*')
      .eq(table === 'salon' ? 'id' : 'salon_id', salonId)
      .gte('updated_at', since)
      .order('updated_at')
      .order('id')
      .range(from, from + PAGE - 1);
    if (error) throw new Error(`${spec.remote}: ${error.message}`);
    const rows = (data ?? []) as Row[];
    await applyRemote(table, rows);
    if (rows.length > 0) newest = rows[rows.length - 1].updated_at as string;
    if (rows.length < PAGE) break;
  }
  localStorage.setItem(cursorKey(table), newest);
}

function newSlug(): string {
  // No look-alike characters, since someone may type this from a poster.
  const alphabet = 'abcdefghjkmnpqrstuvwxyz23456789';
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => alphabet[b % alphabet.length]).join('');
}

/**
 * Finds the salon this device syncs. A device with no salon yet (a second
 * phone, or a reinstall) adopts the owner's salon from the server.
 * Returns null when there is nothing on either side.
 */
async function resolveSalonId(): Promise<string | null> {
  const local = await db.salon.toCollection().first();
  if (local) {
    if (!local.publicSlug) await db.salon.update(local.id, { publicSlug: newSlug() });
    return local.id;
  }
  const { data, error } = await supabase!.from('salons').select('id').order('created_at').limit(1);
  if (error) throw new Error(`salons: ${error.message}`);
  return (data?.[0]?.id as string | undefined) ?? null;
}

let running: Promise<void> | null = null;
let again = false;

/** Pushes local changes and pulls server changes. Calls made while one is running are folded into one more run. */
export function syncNow(): Promise<void> {
  if (!supabase || !status.email) return Promise.resolve();
  if (running) {
    again = true;
    return running;
  }
  running = (async () => {
    do {
      again = false;
      setStatus({ state: 'syncing' });
      try {
        const account = await fetchAccount();
        localStorage.setItem(ACCOUNT_KEY, JSON.stringify(account));
        setStatus({ account });
        // Without a licence there is no salon on the server to sync with.
        const salonId = account.license ? await resolveSalonId() : null;
        if (salonId && account.license) {
          // The server refuses writes for an unusable licence, so do not queue up failures.
          if (isUsable(licenseState(account.license, localToday()))) {
            // The salon goes first: every other row points at it.
            for (const table of SYNCED_TABLES) await push(table);
          }
          for (const table of SYNCED_TABLES) await pull(table, salonId);
        }
        const lastSyncedAt = new Date().toISOString();
        localStorage.setItem('kainchi.sync.last', lastSyncedAt);
        setStatus({ state: 'idle', error: null, lastSyncedAt, pending: await countPending(), ready: true });
      } catch (err) {
        setStatus({
          state: 'error',
          error: err instanceof Error ? err.message : String(err),
          pending: await countPending(),
          ready: true,
        });
      }
    } while (again);
    running = null;
  })();
  return running;
}

// ------------------------------------------------------------------- start

let started = false;

/** Starts background sync. Safe to call more than once. Does nothing without server settings. */
export function startSync(): void {
  if (!supabase || started) return;
  started = true;

  let pushTimer: ReturnType<typeof setTimeout> | undefined;
  setLocalChangeListener(() => {
    clearTimeout(pushTimer);
    pushTimer = setTimeout(() => {
      void countPending().then((pending) => setStatus({ pending }));
      void syncNow();
    }, PUSH_DELAY_MS);
  });

  supabase.auth.onAuthStateChange((_event, session) => {
    const email = session?.user.email ?? null;
    const changed = email !== status.email;
    // A different person signing in must not inherit the last person's licence.
    const stale = email !== null && status.account !== null && status.account.email !== email.toLowerCase();
    setStatus({ email, ...(changed && { ready: false }), ...(stale && { account: null }) });
    // Supabase asks that no other Supabase call is awaited inside this callback.
    if (email && changed) setTimeout(() => void syncNow(), 0);
  });

  setInterval(() => {
    if (document.visibilityState === 'visible' && navigator.onLine) void syncNow();
  }, SYNC_EVERY_MS);
  window.addEventListener('online', () => void syncNow());
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'visible') void syncNow();
  });
  void countPending().then((pending) => setStatus({ pending }));
}

// -------------------------------------------------------------------- auth

/** Emails a sign-in link, which also carries a code that can be typed instead. */
export async function sendSignInLink(email: string): Promise<string | null> {
  const { error } = await supabase!.auth.signInWithOtp({
    email: email.trim(),
    // Back to the page the link was asked from: the app, or the admin page.
    options: { emailRedirectTo: window.location.origin + window.location.pathname },
  });
  return error ? signInProblem(error) : null;
}

export async function verifySignInCode(email: string, code: string): Promise<string | null> {
  const { error } = await supabase!.auth.verifyOtp({ email: email.trim(), token: code.trim(), type: 'email' });
  return error ? signInProblem(error) : null;
}

/** Signs out. Everything already on this device stays and keeps working. */
export async function signOut(): Promise<void> {
  await supabase!.auth.signOut();
}

// ------------------------------------------------------------ public queue

export interface PublicQueueData {
  salon: { name: string; avgServiceMinutes: number | null };
  staff: { id: string; name: string }[];
  /** Services a customer can pick. pricePaise is null unless the salon shows prices on the link. */
  services: { id: string; name: string; nameHi: string; pricePaise: number | null }[];
  entries: {
    id: string;
    token: number;
    name: string;
    status: 'waiting' | 'serving' | 'done' | 'left';
    preferredStaffId: string | null;
    staffId: string | null;
    joinedAt: string;
    startedAt: string | null;
    finishedAt: string | null;
    /** Set when the customer was called and was not there. */
    missedAt?: string | null;
    /** How many services the customer picked, and what is known of their length. Not which ones. */
    serviceCount: number;
    knownMinutes: number;
    unmeasured: boolean;
  }[];
}

/** Today's queue for the customer link. Null when the link matches no salon. */
export async function fetchPublicQueue(slug: string): Promise<PublicQueueData | null> {
  const { data, error } = await supabase!.rpc('public_queue', { p_slug: slug });
  if (error) throw new Error(error.message);
  return (data as PublicQueueData | null) ?? null;
}

export async function joinPublicQueue(input: {
  slug: string;
  name: string;
  phone: string | null;
  preferredStaffId: string | null;
  serviceIds?: string[];
}): Promise<{ id: string; token: number; leaveCode?: string }> {
  const { data, error } = await supabase!.rpc('public_join_queue', {
    p_slug: input.slug,
    p_name: input.name,
    p_phone: input.phone,
    p_preferred_staff_id: input.preferredStaffId,
    p_service_ids: input.serviceIds?.length ? input.serviceIds : null,
  });
  if (error) throw new Error(error.message);
  return data as { id: string; token: number; leaveCode?: string };
}

/**
 * Takes a waiting customer off the queue at their own request. The code is
 * the one their phone was given when they joined, so nobody else can do it.
 * False when the entry is no longer waiting or the code does not match.
 */
export async function leavePublicQueue(slug: string, id: string, leaveCode: string): Promise<boolean> {
  const { data, error } = await supabase!.rpc('public_leave_queue', { p_slug: slug, p_id: id, p_code: leaveCode });
  if (error) throw new Error(error.message);
  return data === true;
}

/** The address customers open, for a salon that has a slug. */
export function customerLink(slug: string): string {
  return `${window.location.origin}${import.meta.env.BASE_URL}q/${slug}`;
}
