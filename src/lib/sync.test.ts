import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, unknown>;

/** A stand-in for the server: tables in memory, behind the few client calls sync makes. */
const server = vi.hoisted(() => {
  const tables = new Map<string, Map<string, Row>>();
  let clock = 0;
  const table = (name: string) => {
    if (!tables.has(name)) tables.set(name, new Map());
    return tables.get(name)!;
  };
  const stamp = () => new Date(Date.UTC(2027, 0, 1, 0, 0, ++clock)).toISOString().replace('Z', '+00:00');

  // Awaitable, like the real query builder.
  class Query {
    private filters: ((row: Row) => boolean)[] = [];
    private window: [number, number] = [0, Infinity];
    constructor(private name: string) {}
    eq(column: string, value: unknown) {
      this.filters.push((row) => row[column] === value);
      return this;
    }
    gte(column: string, value: string) {
      this.filters.push((row) => new Date(row[column] as string) >= new Date(value));
      return this;
    }
    order() {
      return this;
    }
    limit(n: number) {
      this.window = [0, n - 1];
      return this;
    }
    range(from: number, to: number) {
      this.window = [from, to];
      return this;
    }
    then(done: (value: { data: Row[]; error: null }) => unknown, fail?: (reason: unknown) => unknown) {
      const rows = [...table(this.name).values()]
        .filter((row) => this.filters.every((f) => f(row)))
        .sort((a, b) => (a.updated_at as string).localeCompare(b.updated_at as string))
        .slice(this.window[0], this.window[1] + 1);
      return Promise.resolve({ data: rows, error: null }).then(done, fail);
    }
  }

  return {
    tables,
    table,
    /** Writes a row as another device would, with a fresh server stamp. */
    put(name: string, row: Row) {
      table(name).set(row.id as string, { ...row, updated_at: stamp() });
    },
    reset() {
      tables.clear();
    },
    client: {
      from: (name: string) => ({
        upsert: async (rows: Row[]) => {
          for (const row of rows) table(name).set(row.id as string, { ...row, updated_at: stamp() });
          return { error: null };
        },
        select: () => new Query(name),
      }),
      rpc: async (name: string) =>
        name === 'my_account'
          ? {
              data: {
                email: 'owner@example.com',
                isAdmin: false,
                license: { salonName: 'Raj Salon', plan: 'paid', validUntil: null, suspended: false },
              },
              error: null,
            }
          : { data: null, error: { message: `no such function ${name}` } },
      auth: {
        onAuthStateChange: (callback: (event: string, session: unknown) => void) => {
          callback('INITIAL_SESSION', { user: { email: 'owner@example.com' } });
        },
      },
    },
  };
});

vi.mock('./supabase', () => ({ supabase: server.client }));

import { db, type Salon, type Staff } from '../db';
import { createBill } from './bills';
import { joinQueue } from './queue';
import { fromRemote, startSync, syncNow, toRemote } from './sync';

const salon: Salon = {
  id: 'salon-1',
  name: 'Raj Salon',
  language: 'en',
  dayCutoffTime: '04:00',
  entryMode: 'staff',
  allowPriceOverride: false,
  defaultCommissionType: 'percent',
  defaultCommissionValue: 4000,
  createdAt: '2026-12-01T10:00:00.000Z',
};
const imran: Staff = {
  id: 'staff-1',
  salonId: salon.id,
  name: 'Imran',
  pinSalt: 's',
  pinHash: 'h',
  commissionType: 'percent',
  commissionValue: 4000,
  salaryPaise: 0,
  sortOrder: 0,
  active: true,
  createdAt: '2026-12-01T10:00:00.000Z',
};
const haircut = {
  id: 'service-1',
  salonId: salon.id,
  name: 'Haircut',
  nameHi: '',
  pricePaise: 10000,
  sortOrder: 0,
  active: true,
  commissionTypeOverride: null,
  commissionValueOverride: null,
};

beforeEach(async () => {
  await Promise.all(db.tables.map((table) => table.clear()));
  localStorage.clear();
  server.reset();
  startSync();
});

describe('row mapping', () => {
  it('sends every column, with null for a missing value, and none of the device-only fields', () => {
    const remote = toRemote('salon', { ...salon, dirty: 1 });
    expect(remote).toMatchObject({ id: 'salon-1', day_cutoff_time: '04:00', owner_pin_hash: null, public_slug: null });
    expect(remote).not.toHaveProperty('dirty');
  });

  it('reads a server row back as the device stores it', () => {
    const local = fromRemote('queueEntries', {
      id: 'q1',
      salon_id: 'salon-1',
      business_date: '2026-12-31',
      token: 501,
      name: 'Neha',
      phone: null,
      preferred_staff_id: null,
      status: 'waiting',
      joined_at: '2026-12-31T17:41:14.347+00:00',
      staff_id: null,
      started_at: null,
      finished_at: null,
      bill_id: null,
      updated_at: '2026-12-31T17:41:14.4+00:00',
    });
    expect(local).toMatchObject({
      joinedAt: '2026-12-31T17:41:14.347Z',
      syncedAt: '2026-12-31T17:41:14.400Z',
      startedAt: null,
      dirty: 0,
    });
    // A missing optional value stays missing, so "?? default" keeps working.
    expect(fromRemote('salon', { id: 's', avg_service_minutes: null })).not.toHaveProperty('avgServiceMinutes');
  });
});

describe('sync', () => {
  it('pushes everything a device has, marks it clean, and gives the salon a customer link', async () => {
    await db.salon.add(salon);
    await db.staff.add(imran);
    await db.services.add(haircut);
    const bill = await createBill({ salon, staff: imran, services: [haircut], paymentMode: 'cash' });
    await syncNow();

    expect(server.table('salons').get(salon.id)).toMatchObject({ name: 'Raj Salon' });
    expect(server.table('bills').get(bill.id)).toMatchObject({ total_paise: 10000, staff_id: 'staff-1' });
    expect((server.table('bills').get(bill.id)!.items as unknown[]).length).toBe(1);
    expect(server.table('salons').get(salon.id)!.public_slug).toMatch(/^[a-z0-9]{10}$/);
    expect(await db.bills.where('dirty').equals(1).count()).toBe(0);
    expect((await db.bills.get(bill.id))!.syncedAt).not.toBeNull();
  });

  it('marks a row dirty again when it changes, and pushes the change', async () => {
    await db.salon.add(salon);
    await db.staff.add(imran);
    await syncNow();
    await db.staff.update(imran.id, { name: 'Imran Khan' });
    expect((await db.staff.get(imran.id))!.dirty).toBe(1);
    await syncNow();
    expect(server.table('staff').get(imran.id)).toMatchObject({ name: 'Imran Khan' });
    expect((await db.staff.get(imran.id))!.dirty).toBe(0);
  });

  it('pulls a customer who joined from the link, without sending them back', async () => {
    await db.salon.add(salon);
    await syncNow();
    server.put('queue_entries', {
      id: 'q-web',
      salon_id: salon.id,
      business_date: '2026-12-31',
      token: 501,
      name: 'Neha',
      phone: null,
      preferred_staff_id: null,
      status: 'waiting',
      joined_at: '2026-12-31T12:00:00+00:00',
      staff_id: null,
      started_at: null,
      finished_at: null,
      bill_id: null,
    });
    const before = server.table('queue_entries').get('q-web')!.updated_at;
    await syncNow();
    expect(await db.queueEntries.get('q-web')).toMatchObject({ name: 'Neha', token: 501, dirty: 0 });
    await syncNow();
    expect(server.table('queue_entries').get('q-web')!.updated_at).toBe(before);
  });

  it('keeps an unsent local change when the server has an older version of the row', async () => {
    await db.salon.add(salon);
    await db.staff.add(imran);
    await syncNow();
    server.put('staff', { ...toRemote('staff', { ...imran, name: 'Server name' }) });
    await db.staff.update(imran.id, { name: 'Local name' });
    await syncNow();
    expect((await db.staff.get(imran.id))!.name).toBe('Local name');
    expect(server.table('staff').get(imran.id)).toMatchObject({ name: 'Local name' });
  });

  it('brings the salon to a new device that has nothing', async () => {
    for (const [name, row] of [
      ['salons', toRemote('salon', { ...salon, publicSlug: 'abc234', ownerPinHash: 'hash', ownerPinSalt: 'salt' })],
      ['staff', toRemote('staff', { ...imran })],
      ['services', toRemote('services', { ...haircut })],
    ] as const) {
      server.put(name, row);
    }
    await syncNow();
    expect(await db.salon.get(salon.id)).toMatchObject({ name: 'Raj Salon', publicSlug: 'abc234', dirty: 0 });
    expect(await db.staff.count()).toBe(1);
    expect(await db.services.count()).toBe(1);
  });

  it('keeps counter tokens out of the range the customer link uses', async () => {
    await db.salon.add(salon);
    const now = new Date('2026-12-31T12:00:00');
    await joinQueue({ salon, name: 'Ravi', now });
    await db.queueEntries.add({
      ...(await db.queueEntries.toArray())[0],
      id: 'q-web',
      token: 501,
      name: 'Neha',
      joinedAt: new Date('2026-12-31T12:01:00').toISOString(),
    });
    expect((await joinQueue({ salon, name: 'Mohan', now: new Date('2026-12-31T12:02:00') })).token).toBe(2);
  });
});
