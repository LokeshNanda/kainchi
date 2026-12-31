import { db, type QueueEntry, type Salon, type Service, type Staff } from '../db';
import { businessDate } from './businessDate';

/** Used for wait estimates until the salon sets its own figure or enough customers have been timed. */
export const DEFAULT_SERVICE_MINUTES = 20;

/** A chair that has run past the usual time is assumed to free up this soon. */
const OVERRUN_MINUTES = 2;

/** Timed customers needed before today's real pace replaces the salon's usual figure. */
const MIN_SAMPLES = 3;

/** Timed visits needed before a service's real length replaces the owner's guess. */
export const MIN_LEARN_SAMPLES = 5;

/** Only the most recent visits count, so a service that got quicker or slower is picked up. */
const LEARN_FROM_LAST = 20;

/** A visit shorter or longer than this says nothing about how long a service takes. */
const SHORTEST_VISIT = 3;
const LONGEST_VISIT = 180;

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
  serviceIds?: string[];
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
      ...(input.serviceIds?.length && { serviceIds: input.serviceIds }),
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
  return db.transaction('rw', db.queueEntries, db.staff, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || entry.status !== 'waiting') return false;
    const day = await queueFor(entry.businessDate);
    if (day.some((e) => e.status === 'serving' && e.staffId === staffId)) return false;
    await db.queueEntries.update(entryId, {
      status: 'serving',
      staffId,
      startedAt: now.toISOString(),
      // They turned up after all.
      missedAt: null,
      syncedAt: null,
    });
    await clearAway(staffId);
    return true;
  });
}

/**
 * The customer was called and is not in the shop. The first time they are
 * passed over: they keep their token, stop counting in the wait, and can
 * still be taken when they arrive. A second time removes them.
 */
export async function markNotHere(entryId: string, now: Date = new Date()): Promise<'skipped' | 'removed' | null> {
  return db.transaction('rw', db.queueEntries, async () => {
    const entry = await db.queueEntries.get(entryId);
    if (!entry || entry.status !== 'waiting') return null;
    if (entry.missedAt) {
      await db.queueEntries.update(entryId, { status: 'left', finishedAt: now.toISOString(), syncedAt: null });
      return 'removed';
    }
    await db.queueEntries.update(entryId, { missedAt: now.toISOString(), syncedAt: null });
    return 'skipped';
  });
}

/** Still in line: waiting, and not passed over as a no-show. */
export function inLine(entry: Pick<QueueEntry, 'status' | 'missedAt'>): boolean {
  return entry.status === 'waiting' && !entry.missedAt;
}

/**
 * Seats a customer who never joined the queue straight into a staff member's
 * chair, so the chair counts as busy and the visit is timed. The bill closes
 * it like any other visit. Returns null if that chair is already taken.
 */
export async function startWalkIn(input: {
  salon: Salon;
  staffId: string;
  /** What to call the customer, since no name is asked for. */
  name: string;
  now?: Date;
}): Promise<QueueEntry | null> {
  const now = input.now ?? new Date();
  const date = businessDate(now, input.salon.dayCutoffTime);
  return db.transaction('rw', db.queueEntries, db.staff, async () => {
    const today = await queueFor(date);
    if (today.some((e) => e.status === 'serving' && e.staffId === input.staffId)) return null;
    const entry: QueueEntry = {
      id: crypto.randomUUID(),
      salonId: input.salon.id,
      businessDate: date,
      token: Math.max(0, ...today.map((e) => e.token).filter((n) => n <= WEB_TOKEN_BASE)) + 1,
      name: input.name,
      phone: null,
      preferredStaffId: null,
      status: 'serving',
      joinedAt: now.toISOString(),
      staffId: input.staffId,
      startedAt: now.toISOString(),
      finishedAt: null,
      billId: null,
      syncedAt: null,
    };
    await db.queueEntries.add(entry);
    await clearAway(input.staffId);
    return entry;
  });
}

/** Away means away today: the mark wears off when the business day ends. */
export function isAway(staff: Pick<Staff, 'awayDate'>, today: string): boolean {
  return staff.awayDate === today;
}

/** Marks a staff member away for a business day, or back (null). */
export async function setAway(staffId: string, date: string | null): Promise<void> {
  await db.staff.update(staffId, { awayDate: date });
}

/** Someone who takes a customer is plainly back. */
async function clearAway(staffId: string): Promise<void> {
  const staff = await db.staff.get(staffId);
  if (staff?.awayDate) await db.staff.update(staffId, { awayDate: null });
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
    .filter((minutes) => minutes >= SHORTEST_VISIT && minutes <= LONGEST_VISIT);
  if (timed.length < MIN_SAMPLES) return usual;
  return Math.round(timed.reduce((sum, m) => sum + m, 0) / timed.length);
}

/**
 * Minutes each service takes, by service id: what timed visits show once
 * there are enough of them, else the owner's figure. The owner's figure wins
 * outright when they have fixed it. A service with no figure is left out.
 */
export function serviceTimes(
  services: Pick<Service, 'id' | 'durationMinutes' | 'learnedMinutes' | 'learnedSamples' | 'fixedDuration'>[],
): Map<string, number> {
  const times = new Map<string, number>();
  for (const s of services) {
    const learned = !s.fixedDuration && (s.learnedSamples ?? 0) >= MIN_LEARN_SAMPLES ? s.learnedMinutes : undefined;
    const minutes = learned ?? s.durationMinutes;
    if (minutes) times.set(s.id, minutes);
  }
  return times;
}

/**
 * Minutes one visit takes, from the services picked. `known` is the total for
 * the picked services that have a figure. With nothing picked it is the usual
 * time, and it never drops below the usual time while any picked service has
 * no figure.
 */
export function visitMinutes(picked: number, known: number, unmeasured: boolean, usual: number): number {
  if (picked === 0) return usual;
  return unmeasured ? Math.max(known, usual) : known;
}

/** Minutes this customer's visit is expected to take. */
export function minutesForEntry(entry: QueueEntry, times: Map<string, number>, usual: number): number {
  const ids = entry.serviceIds ?? [];
  let known = 0;
  let unmeasured = false;
  for (const id of ids) {
    const minutes = times.get(id);
    if (minutes === undefined) unmeasured = true;
    else known += minutes;
  }
  return visitMinutes(ids.length, known, unmeasured, usual);
}

/** One billed visit that was for a single service, so its length is that service's length. */
export interface TimedVisit {
  serviceId: string;
  minutes: number;
  finishedAt: string;
}

/**
 * How long each service really takes: the middle value of its most recent
 * timed visits, so one odd visit does not move the figure. Services with too
 * few visits are left out.
 */
export function learnedTimes(visits: TimedVisit[]): Map<string, { minutes: number; samples: number }> {
  const byService = new Map<string, TimedVisit[]>();
  for (const v of visits) {
    if (v.minutes < SHORTEST_VISIT || v.minutes > LONGEST_VISIT) continue;
    byService.set(v.serviceId, [...(byService.get(v.serviceId) ?? []), v]);
  }
  const learned = new Map<string, { minutes: number; samples: number }>();
  for (const [serviceId, list] of byService) {
    const recent = list.sort((a, b) => b.finishedAt.localeCompare(a.finishedAt)).slice(0, LEARN_FROM_LAST);
    if (recent.length < MIN_LEARN_SAMPLES) continue;
    const sorted = recent.map((v) => v.minutes).sort((a, b) => a - b);
    const mid = Math.floor(sorted.length / 2);
    const median = sorted.length % 2 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
    learned.set(serviceId, { minutes: Math.round(median), samples: recent.length });
  }
  return learned;
}

/**
 * Works out how long each service takes from the salon's own queue history
 * and saves it on the service. A visit counts when the customer was called
 * from the queue and then billed for exactly one service: the time between
 * the two is that service's length.
 */
export async function learnServiceTimes(salonId: string): Promise<void> {
  const done = await db.queueEntries
    .filter((e) => e.status === 'done' && !!e.billId && !!e.startedAt && !!e.finishedAt)
    .toArray();
  const bills = await db.bills.bulkGet(done.map((e) => e.billId!));
  const visits: TimedVisit[] = [];
  done.forEach((e, i) => {
    const bill = bills[i];
    if (!bill || bill.status !== 'active' || bill.items.length !== 1) return;
    visits.push({
      serviceId: bill.items[0].serviceId,
      minutes: (new Date(e.finishedAt!).getTime() - new Date(e.startedAt!).getTime()) / 60_000,
      finishedAt: e.finishedAt!,
    });
  });
  const learned = learnedTimes(visits);
  const services = await db.services.where('salonId').equals(salonId).toArray();
  for (const s of services) {
    const next = learned.get(s.id);
    if (!next || (next.minutes === s.learnedMinutes && next.samples === s.learnedSamples)) continue;
    await db.services.update(s.id, { learnedMinutes: next.minutes, learnedSamples: next.samples });
  }
}

/**
 * Estimated minutes until each waiting customer is called, by entry id.
 *
 * Each working staff member is a chair. A chair serving someone frees up when
 * that customer's visit time has passed. Customers are seated in arrival order, on the
 * chair of the staff member they asked for or else the one that frees first.
 */
export function estimateWaits(
  entries: QueueEntry[],
  workingStaffIds: string[],
  now: Date,
  /** Minutes per visit: one figure for everyone, or worked out per customer. */
  minutesEach: number | ((entry: QueueEntry) => number),
): Map<string, number> {
  const minutesOf = typeof minutesEach === 'number' ? () => minutesEach : minutesEach;
  const waits = new Map<string, number>();
  const freeIn = new Map<string, number>(workingStaffIds.map((id) => [id, 0]));
  for (const e of entries) {
    if (e.status !== 'serving' || !e.staffId || !e.startedAt || !freeIn.has(e.staffId)) continue;
    const elapsed = (now.getTime() - new Date(e.startedAt).getTime()) / 60_000;
    freeIn.set(e.staffId, Math.max(minutesOf(e) - elapsed, OVERRUN_MINUTES));
  }
  // A customer who was called and was not there holds up no one behind them.
  const waiting = entries.filter(inLine).sort(byArrival);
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
    freeIn.set(chair!, wait + minutesOf(e));
  }
  return waits;
}

/** Estimated wait for someone who joined right now and would take anyone. */
export function waitForNewcomer(
  entries: QueueEntry[],
  workingStaffIds: string[],
  now: Date,
  minutesEach: number | ((entry: QueueEntry) => number),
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
