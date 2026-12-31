import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { db, type Bill, type QueueEntry, type Service } from '../db';
import { learnServiceTimes } from './queue';

const service = (id: string, fields: Partial<Service> = {}): Service => ({
  id,
  salonId: 's',
  name: id,
  nameHi: '',
  pricePaise: 10000,
  sortOrder: 0,
  active: true,
  commissionTypeOverride: null,
  commissionValueOverride: null,
  ...fields,
});

let n = 0;
/** A customer called from the queue and billed `minutes` later for the given services. */
async function visit(serviceIds: string[], minutes: number, billStatus: Bill['status'] = 'active') {
  n += 1;
  const start = new Date(2026, 11, 1, 10, n);
  const end = new Date(start.getTime() + minutes * 60_000);
  const billId = `b${n}`;
  await db.bills.add({
    id: billId,
    status: billStatus,
    items: serviceIds.map((serviceId) => ({ id: `${billId}-${serviceId}`, serviceId })),
  } as unknown as Bill);
  await db.queueEntries.add({
    id: `q${n}`,
    salonId: 's',
    businessDate: '2026-12-01',
    status: 'done',
    startedAt: start.toISOString(),
    finishedAt: end.toISOString(),
    billId,
  } as unknown as QueueEntry);
}

beforeEach(async () => {
  await Promise.all([db.services.clear(), db.bills.clear(), db.queueEntries.clear()]);
  await db.services.bulkAdd([service('cut', { durationMinutes: 20 }), service('colour')]);
});

describe('learnServiceTimes', () => {
  it('saves the real time on a service once five single-service visits are timed', async () => {
    for (const m of [26, 28, 30, 32]) await visit(['cut'], m);
    await learnServiceTimes('s');
    expect((await db.services.get('cut'))?.learnedMinutes).toBeUndefined();

    await visit(['cut'], 34);
    await learnServiceTimes('s');
    const cut = await db.services.get('cut');
    expect(cut).toMatchObject({ learnedMinutes: 30, learnedSamples: 5, durationMinutes: 20 });
    // A learned time is a local change that has to reach the server.
    expect(cut?.dirty).toBe(1);
  });

  it('learns nothing from visits billed for several services, or from cancelled bills', async () => {
    for (let i = 0; i < 6; i += 1) await visit(['cut', 'colour'], 100);
    for (let i = 0; i < 6; i += 1) await visit(['colour'], 90, 'cancelled');
    await learnServiceTimes('s');
    expect((await db.services.get('colour'))?.learnedMinutes).toBeUndefined();
    expect((await db.services.get('cut'))?.learnedMinutes).toBeUndefined();
  });

  it('leaves a service alone when nothing changed', async () => {
    for (const m of [30, 30, 30, 30, 30]) await visit(['cut'], m);
    await learnServiceTimes('s');
    await db.services.update('cut', { dirty: 0 });
    await learnServiceTimes('s');
    expect((await db.services.get('cut'))?.dirty).toBe(0);
  });
});
