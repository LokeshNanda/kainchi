import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type QueueEntry, type Salon, type Service, type Staff } from '../db';
import { localName } from '../i18n';
import { businessDate } from '../lib/businessDate';
import {
  DEFAULT_SERVICE_MINUTES,
  estimateWaits,
  inLine,
  isAway,
  minutesForEntry,
  queueFor,
  serviceMinutes,
  serviceTimes,
  waitForNewcomer,
} from '../lib/queue';
import type { PickableService } from './QueueJoin';

export interface LiveQueue {
  /** False until the first read from the database has finished. */
  loaded: boolean;
  /** Staff at work right now, in display order. Each one is a chair. */
  staff: Staff[];
  /** Staff marked away today. They take no customers and are not a chair. */
  away: Staff[];
  /** Today's business date. */
  date: string;
  waiting: QueueEntry[];
  serving: QueueEntry[];
  /** Estimated minutes until each waiting customer is called, by entry id. */
  waits: Map<string, number>;
  /** Estimated minutes for someone joining now. */
  newcomerWait: number;
  now: Date;
  /** Services a joining customer can pick, with or without prices. */
  pickable: (withPrices: boolean) => PickableService[];
  /** The services a customer picked, as text. Empty when they picked none. */
  pickedText: (entry: QueueEntry) => string;
}

/** Today's queue with wait estimates, kept current as entries change and time passes. */
export function useQueue(salon: Salon): LiveQueue {
  // Estimates depend on how long each chair has been busy, so they age with the clock.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const date = businessDate(now, salon.dayCutoffTime);
  const entries = useLiveQuery(() => queueFor(date), [date]);
  const staff = useLiveQuery(
    async () => (await db.staff.where('salonId').equals(salon.id).sortBy('sortOrder')).filter((s) => s.active),
    [salon.id],
  );

  const services = useLiveQuery(
    () => db.services.where('salonId').equals(salon.id).sortBy('sortOrder'),
    [salon.id],
  );

  const all = entries ?? [];
  const offered: Service[] = services ?? [];
  const times = serviceTimes(offered);
  const working = (staff ?? []).filter((s) => !isAway(s, date));
  const ids = working.map((s) => s.id);
  // Customers who picked services count for those services' time, the rest for the usual time.
  const usual = serviceMinutes(all, salon.avgServiceMinutes ?? DEFAULT_SERVICE_MINUTES);
  const each = (entry: QueueEntry) => minutesForEntry(entry, times, usual);
  return {
    loaded: entries !== undefined && staff !== undefined && services !== undefined,
    staff: working,
    away: (staff ?? []).filter((s) => isAway(s, date)),
    date,
    // Customers who were called and were not there go to the end, in arrival order.
    waiting: [...all.filter(inLine), ...all.filter((e) => e.status === 'waiting' && !!e.missedAt)],
    serving: all.filter((e) => e.status === 'serving'),
    waits: estimateWaits(all, ids, now, each),
    newcomerWait: waitForNewcomer(all, ids, now, each),
    now,
    pickable: (withPrices) =>
      offered
        .filter((s) => s.active)
        .map((s) => ({ id: s.id, label: localName(s), pricePaise: withPrices ? s.pricePaise : null })),
    pickedText: (entry) =>
      (entry.serviceIds ?? [])
        .map((id) => offered.find((s) => s.id === id))
        .filter((s): s is Service => !!s)
        .map((s) => localName(s))
        .join(', '),
  };
}
