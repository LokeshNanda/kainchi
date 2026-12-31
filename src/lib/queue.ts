import { db, type QueueEntry, type Salon } from '../db';
import { businessDate } from './businessDate';

/** Used for wait estimates until the salon sets its own figure or enough customers have been timed. */
export const DEFAULT_SERVICE_MINUTES = 20;

/** A chair that has run past the usual time is assumed to free up this soon. */
const OVERRUN_MINUTES = 2;

/** Timed customers needed before today's real pace replaces the salon's usual figure. */
const MIN_SAMPLES = 3;

/**
 * Tokens above this are given by the server to customers who join from the
 * customer link. The counter stays at or below it, so the two can never hand
 * out the same number, even while the counter phone is offline.
 */
export const WEB_TOKEN_BASE = 500;

/** Arrival order. Tokens are only labels, since counter and link tokens come from separate ranges. */
export function byArrival(a: QueueEntry, b: QueueEntry): number {
  return a.joinedAt.localeCompare(b.joinedAt) || a.token - b.token;
}

/** The queue for one business day, in arrival order. */
export async function queueFor(date: string): Promise<QueueEntry[]> {
  return (await db.queueEntries.where('businessDate').equals(date).toArray()).sort(byArrival);
}

export interface JoinInput {
  salon: Salon;
  name: string;
  phone?: string | null;
  preferredStaffId?: string | null;
  now?: Date;
}

/** Adds a customer to the end of today's queue and gives them the next token. */
export async function joinQueue(input: JoinInput): Promise<QueueEntry> {
  const now = input.now ?? new Date();
  const date = businessDate(now, input.salon.dayCutoffTime);
  return db.transaction('rw', db.queueEntries, async () => {
    const today = await queueFor(date);
    const entry: QueueEntry = {
      id: crypto.randomUUID(),
      salonId: input.salon.id,
      businessDate: date,
      token: Math.max(0, ...today.map((e) => e.token).filter((n) => n <= WEB_TOKEN_BASE)) + 1,
      name: input.name.trim(),
      phone: input.phone?.trim() || null,
      preferredStaffId: input.preferredStaffId ?? null,
      status: 'waiting',
      joinedAt: now.toISOString(),
      staffId: null,
      startedAt: null,
      finishedAt: null,
      billId: null,
      syncedAt: null,
    };
    await db.queueEntries.add(entry);
    return entry;
  });
}

/**
 * Calls a waiting customer to a staff member's chair. Returns false if the
 * customer is no longer waiting or the staff member is already serving someone.
 */
export async function startServing(entryId: string, staffId: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || entry.status !== 'waiting') return false;
    const day = await queueFor(entry.businessDate);
    if (day.some((e) => e.status === 'serving' && e.staffId === staffId)) return false;
    await db.queueEntries.update(entryId, {
      status: 'serving',
      staffId,
      startedAt: now.toISOString(),
      syncedAt: null,
    });
    return true;
  });
}

/** Puts a called customer back in the queue, keeping their token and place. */
export async function backToWaiting(entryId: string): Promise<boolean> {
  return db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || entry.status !== 'serving') return false;
    await db.queueEntries.update(entryId, { status: 'waiting', staffId: null, startedAt: null, syncedAt: null });
    return true;
  });
}

/** The customer walked out, or was added by mistake. The row is kept. */
export async function markLeft(entryId: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || (entry.status !== 'waiting' && entry.status !== 'serving')) return false;
    await db.queueEntries.update(entryId, { status: 'left', finishedAt: now.toISOString(), syncedAt: null });
    return true;
  });
}

/** The customer being served has been billed. */
export async function finishServing(entryId: string, billId: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || entry.status !== 'serving') return false;
    await db.queueEntries.update(entryId, {
      status: 'done',
      billId,
      finishedAt: now.toISOString(),
      syncedAt: null,
    });
    return true;
  });
}

/** A bill was undone, so its customer goes back to being served. */
export async function reopenForBill(billId: string): Promise<void> {
  await db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.filter((e) => e.billId === billId && e.status === 'done').first();
    if (!entry) return;
    await db.queueEntries.update(entry.id, { status: 'serving', billId: null, finishedAt: null, syncedAt: null });
  });
}

/**
 * Minutes one customer takes. Uses how long today's billed customers actually
 * took once a few have been timed, and the salon's usual figure before that.
 */
export function serviceMinutes(entries: QueueEntry[], usual: number): number {
  const timed = entries
    .filter((e) => e.status === 'done' && e.startedAt && e.finishedAt)
    .map((e) => (new Date(e.finishedAt!).getTime() - new Date(e.startedAt!).getTime()) / 60_000)
    // A bill entered seconds after the call, or hours later, says nothing about the pace.
    .filter((minutes) => minutes >= 3 && minutes <= 180);
  if (timed.length < MIN_SAMPLES) return usual;
  return Math.round(timed.reduce((sum, m) => sum + m, 0) / timed.length);
}

/**
 * Estimated minutes until each waiting customer is called, by entry id.
 *
 * Each working staff member is a chair. A chair serving someone frees up when
 * the usual time has passed. Customers are seated in arrival order, on the
 * chair of the staff member they asked for or else the one that frees first.
 */
export function estimateWaits(
  entries: QueueEntry[],
  workingStaffIds: string[],
  now: Date,
  minutesEach: number,
): Map<string, number> {
  const waits = new Map<string, number>();
  const freeIn = new Map<string, number>(workingStaffIds.map((id) => [id, 0]));
  for (const e of entries) {
    if (e.status !== 'serving' || !e.staffId || !e.startedAt || !freeIn.has(e.staffId)) continue;
    const elapsed = (now.getTime() - new Date(e.startedAt).getTime()) / 60_000;
    freeIn.set(e.staffId, Math.max(minutesEach - elapsed, OVERRUN_MINUTES));
  }
  const waiting = entries.filter((e) => e.status === 'waiting').sort(byArrival);
  for (const e of waiting) {
    if (freeIn.size === 0) {
      waits.set(e.id, 0);
      continue;
    }
    let chair = e.preferredStaffId && freeIn.has(e.preferredStaffId) ? e.preferredStaffId : null;
    if (!chair) {
      for (const [id, minutes] of freeIn) {
        if (chair === null || minutes < freeIn.get(chair)!) chair = id;
      }
    }
    const wait = freeIn.get(chair!)!;
    waits.set(e.id, Math.round(wait));
    freeIn.set(chair!, wait + minutesEach);
  }
  return waits;
}

/** Estimated wait for someone who joined right now and would take anyone. */
export function waitForNewcomer(
  entries: QueueEntry[],
  workingStaffIds: string[],
  now: Date,
  minutesEach: number,
): number {
  const phantom = {
    id: 'newcomer',
    status: 'waiting',
    token: Number.MAX_SAFE_INTEGER,
    joinedAt: '9999',
    preferredStaffId: null,
  } as QueueEntry;
  return estimateWaits([...entries, phantom], workingStaffIds, now, minutesEach).get('newcomer') ?? 0;
}

/** Rounds a wait up to the next 5 minutes, since the estimate is not precise to the minute. */
export function roundWait(minutes: number): number {
  return Math.ceil(minutes / 5) * 5;
}
