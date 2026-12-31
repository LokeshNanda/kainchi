import { describe, expect, it } from 'vitest';
import type { QueueEntry } from '../db';
import {
  estimateWaits,
  learnedTimes,
  minutesForEntry,
  roundWait,
  serviceMinutes,
  serviceTimes,
  waitForNewcomer,
  type TimedVisit,
} from './queue';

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

  it('does not make anyone wait behind a customer who was called and was not there', () => {
    const noShow = entry(1, { missedAt: minutesAgo(2) });
    const waits = estimateWaits([noShow, entry(2), entry(3)], ['a'], NOW, 20);
    expect(waits.has('e1')).toBe(false);
    expect(waits.get('e2')).toBe(0);
    expect(waits.get('e3')).toBe(20);
    expect(waitForNewcomer([noShow, entry(2)], ['a'], NOW, 20)).toBe(20);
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

describe('serviceTimes', () => {
  it('uses the owner\'s guess until five visits have been timed, then the real time', () => {
    const times = serviceTimes([
      { id: 'cut', durationMinutes: 20 },
      { id: 'colour', durationMinutes: 60, learnedMinutes: 85, learnedSamples: 5 },
      { id: 'shave', durationMinutes: 10, learnedMinutes: 30, learnedSamples: 4 },
      { id: 'facial', learnedMinutes: 40, learnedSamples: 9 },
      { id: 'unknown' },
    ]);
    expect(Object.fromEntries(times)).toEqual({ cut: 20, colour: 85, shave: 10, facial: 40 });
  });
});

describe('serviceTimes with a fixed figure', () => {
  it('keeps the owner\'s minutes even after visits have been timed', () => {
    const times = serviceTimes([
      { id: 'colour', durationMinutes: 60, learnedMinutes: 85, learnedSamples: 12, fixedDuration: true },
      { id: 'cut', durationMinutes: 20, learnedMinutes: 30, learnedSamples: 12, fixedDuration: false },
    ]);
    expect(Object.fromEntries(times)).toEqual({ colour: 60, cut: 30 });
  });
});

describe('minutesForEntry', () => {
  const times = new Map([
    ['cut', 20],
    ['colour', 85],
  ]);

  it('is the usual time for a customer who picked nothing', () => {
    expect(minutesForEntry(entry(1), times, 25)).toBe(25);
  });

  it('adds up the picked services', () => {
    expect(minutesForEntry(entry(1, { serviceIds: ['cut', 'colour'] }), times, 25)).toBe(105);
    expect(minutesForEntry(entry(1, { serviceIds: ['cut'] }), times, 25)).toBe(20);
  });

  it('never goes below the usual time while a picked service has no figure', () => {
    expect(minutesForEntry(entry(1, { serviceIds: ['massage'] }), times, 25)).toBe(25);
    expect(minutesForEntry(entry(1, { serviceIds: ['cut', 'massage'] }), times, 25)).toBe(25);
    expect(minutesForEntry(entry(1, { serviceIds: ['colour', 'massage'] }), times, 25)).toBe(85);
  });
});

describe('estimateWaits with picked services', () => {
  const times = new Map([
    ['cut', 20],
    ['colour', 90],
  ]);
  const each = (e: QueueEntry) => minutesForEntry(e, times, 20);

  it('makes the customer behind a long service wait for all of it', () => {
    const waits = estimateWaits(
      [
        entry(1, { status: 'serving', staffId: 'a', startedAt: minutesAgo(10), serviceIds: ['colour'] }),
        entry(2, { joinedAt: minutesAgo(5) }),
        entry(3, { joinedAt: minutesAgo(4), serviceIds: ['colour'] }),
        entry(4, { joinedAt: minutesAgo(3) }),
      ],
      ['a'],
      NOW,
      each,
    );
    // 80 left of the colour, then a usual 20, then another 90-minute colour.
    expect([waits.get('e2'), waits.get('e3'), waits.get('e4')]).toEqual([80, 100, 190]);
  });
});

describe('learnedTimes', () => {
  const visits = (serviceId: string, minutes: number[]): TimedVisit[] =>
    minutes.map((m, i) => ({ serviceId, minutes: m, finishedAt: `2026-12-${String(i + 1).padStart(2, '0')}T10:00:00.000Z` }));

  it('needs five timed visits before it says anything', () => {
    expect(learnedTimes(visits('cut', [20, 22, 24, 26])).size).toBe(0);
    expect(learnedTimes(visits('cut', [20, 22, 24, 26, 28])).get('cut')).toEqual({ minutes: 24, samples: 5 });
  });

  it('takes the middle value, so one odd visit does not move it', () => {
    expect(learnedTimes(visits('cut', [20, 21, 22, 23, 150])).get('cut')?.minutes).toBe(22);
  });

  it('leaves out visits that are clearly not a service: billed at once, or hours later', () => {
    expect(learnedTimes(visits('cut', [1, 2, 20, 22, 24, 26, 400])).size).toBe(0);
  });

  it('looks only at the 20 most recent visits', () => {
    const old = Array.from({ length: 10 }, () => 60);
    const recent = Array.from({ length: 20 }, () => 30);
    expect(learnedTimes(visits('cut', [...old, ...recent])).get('cut')).toEqual({ minutes: 30, samples: 20 });
  });

  it('keeps services apart', () => {
    const learned = learnedTimes([...visits('cut', [20, 20, 20, 20, 20]), ...visits('colour', [90, 90, 90, 90, 90])]);
    expect(learned.get('cut')?.minutes).toBe(20);
    expect(learned.get('colour')?.minutes).toBe(90);
  });
});
