import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { db, type QueueEntry, type Salon, type Staff } from '../db';
import { businessDate } from '../lib/businessDate';
import { DEFAULT_SERVICE_MINUTES, estimateWaits, queueFor, serviceMinutes, waitForNewcomer } from '../lib/queue';

export interface LiveQueue {
  /** False until the first read from the database has finished. */
  loaded: boolean;
  /** Staff currently working, in display order. */
  staff: Staff[];
  waiting: QueueEntry[];
  serving: QueueEntry[];
  /** Estimated minutes until each waiting customer is called, by entry id. */
  waits: Map<string, number>;
  /** Estimated minutes for someone joining now. */
  newcomerWait: number;
  now: Date;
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

  const all = entries ?? [];
  const working = staff ?? [];
  const ids = working.map((s) => s.id);
  const each = serviceMinutes(all, salon.avgServiceMinutes ?? DEFAULT_SERVICE_MINUTES);
  return {
    loaded: entries !== undefined && staff !== undefined,
    staff: working,
    waiting: all.filter((e) => e.status === 'waiting'),
    serving: all.filter((e) => e.status === 'serving'),
    waits: estimateWaits(all, ids, now, each),
    newcomerWait: waitForNewcomer(all, ids, now, each),
    now,
  };
}
