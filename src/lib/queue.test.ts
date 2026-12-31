import { describe, expect, it } from 'vitest';
import type { QueueEntry } from '../db';
import { estimateWaits, roundWait, serviceMinutes, waitForNewcomer } from './queue';

const NOW = new Date('2026-12-31T12:00:00');
const minutesAgo = (n: number) => new Date(NOW.getTime() - n * 60_000).toISOString();

function entry(token: number, fields: Partial<QueueEntry> = {}): QueueEntry {
  return {
    id: `e${token}`,
    salonId: 's',
    businessDate: '2026-12-31',
    token,
    name: `Customer ${token}`,
    phone: null,
    preferredStaffId: null,
    status: 'waiting',
    joinedAt: minutesAgo(30),
    staffId: null,
    startedAt: null,
    finishedAt: null,
    billId: null,
    syncedAt: null,
    ...fields,
  };
}

describe('estimateWaits', () => {
  it('seats the first customers at once when chairs are free', () => {
    const waits = estimateWaits([entry(1), entry(2), entry(3)], ['a', 'b'], NOW, 20);
    expect([waits.get('e1'), waits.get('e2'), waits.get('e3')]).toEqual([0, 0, 20]);
  });

  it('waits for a busy chair to finish its usual time', () => {
    const serving = entry(1, { status: 'serving', staffId: 'a', startedAt: minutesAgo(5) });
    const waits = estimateWaits([serving, entry(2), entry(3)], ['a'], NOW, 20);
    expect(waits.get('e2')).toBe(15);
    expect(waits.get('e3')).toBe(35);
  });

  it('assumes a chair running over time frees up shortly, never in the past', () => {
    const serving = entry(1, { status: 'serving', staffId: 'a', startedAt: minutesAgo(50) });
    expect(estimateWaits([serving, entry(2)], ['a'], NOW, 20).get('e2')).toBe(2);
  });

  it('keeps a customer for the staff member they asked for, even if another chair is free', () => {
    const serving = entry(1, { status: 'serving', staffId: 'a', startedAt: minutesAgo(5) });
    const waits = estimateWaits([serving, entry(2, { preferredStaffId: 'a' }), entry(3)], ['a', 'b'], NOW, 20);
    expect(waits.get('e2')).toBe(15);
    expect(waits.get('e3')).toBe(0);
  });

  it('treats a preference for someone not working today as no preference', () => {
    const waits = estimateWaits([entry(1, { preferredStaffId: 'gone' })], ['a'], NOW, 20);
    expect(waits.get('e1')).toBe(0);
  });

  it('ignores customers who are done or have left', () => {
    const waits = estimateWaits([entry(1, { status: 'left' }), entry(2, { status: 'done' }), entry(3)], ['a'], NOW, 20);
    expect(waits.size).toBe(1);
    expect(waits.get('e3')).toBe(0);
  });
});

describe('waitForNewcomer', () => {
  it('is the wait behind everyone already in the queue', () => {
    expect(waitForNewcomer([entry(1), entry(2)], ['a'], NOW, 20)).toBe(40);
    expect(waitForNewcomer([], ['a'], NOW, 20)).toBe(0);
  });
});

describe('serviceMinutes', () => {
  const done = (token: number, minutes: number) =>
    entry(token, { status: 'done', startedAt: minutesAgo(60), finishedAt: minutesAgo(60 - minutes) });

  it('uses the usual figure until three customers have been timed', () => {
    expect(serviceMinutes([done(1, 10), done(2, 12)], 20)).toBe(20);
  });

  it('then uses the average of today, leaving out times that are clearly not a service', () => {
    expect(serviceMinutes([done(1, 10), done(2, 12), done(3, 14), done(4, 1), done(5, 300)], 20)).toBe(12);
  });
});

describe('roundWait', () => {
  it('rounds up to the next 5 minutes', () => {
    expect([roundWait(1), roundWait(15), roundWait(16)]).toEqual([5, 15, 20]);
  });
});
