import { describe, expect, it } from 'vitest';
import type { BillItem } from '../db';
import { businessDate, datesBetween, monthStart } from './businessDate';
import { buildReport } from './reports';
import type { Bill, Staff } from '../db';
import { commissionPaise, ruleFor, scaleToTotal, sumCommission, sumPrice } from './commission';
import { formatRupees, parseRupees } from './money';
import { hashPin } from './pin';

describe('commissionPaise', () => {
  it('takes a percentage of the price', () => {
    expect(commissionPaise({ type: 'percent', value: 4000 }, 10000)).toBe(4000);
    expect(commissionPaise({ type: 'percent', value: 3350 }, 5000)).toBe(1675);
  });

  it('pays a fixed amount whatever the price', () => {
    expect(commissionPaise({ type: 'fixed_per_service', value: 3000 }, 10000)).toBe(3000);
    expect(commissionPaise({ type: 'fixed_per_service', value: 3000 }, 0)).toBe(3000);
  });

  it('pays nothing for no commission', () => {
    expect(commissionPaise({ type: 'none', value: 0 }, 10000)).toBe(0);
  });
});

describe('ruleFor', () => {
  const staff = { commissionType: 'percent' as const, commissionValue: 4000 };

  it('uses the staff default when the service has no override', () => {
    expect(ruleFor(staff, { commissionTypeOverride: null, commissionValueOverride: null })).toEqual({
      type: 'percent',
      value: 4000,
    });
  });

  it('lets a service override replace the staff default', () => {
    expect(ruleFor(staff, { commissionTypeOverride: 'percent', commissionValueOverride: 2000 })).toEqual({
      type: 'percent',
      value: 2000,
    });
    expect(ruleFor(staff, { commissionTypeOverride: 'none', commissionValueOverride: null })).toEqual({
      type: 'none',
      value: 0,
    });
  });

  it('pays the owner no commission, even on a service with its own rate', () => {
    const owner = { ...staff, isOwner: true };
    expect(ruleFor(owner, { commissionTypeOverride: null, commissionValueOverride: null })).toEqual({
      type: 'none',
      value: 0,
    });
    expect(ruleFor(owner, { commissionTypeOverride: 'fixed_per_service', commissionValueOverride: 5000 })).toEqual({
      type: 'none',
      value: 0,
    });
  });
});

describe('scaleToTotal', () => {
  const line = (pricePaise: number, type: BillItem['commissionType'], value: number): BillItem => ({
    id: String(pricePaise),
    serviceId: 's',
    serviceName: 'x',
    serviceNameHi: '',
    pricePaise,
    commissionType: type,
    commissionValue: value,
    commissionPaise: 0,
  });

  it('keeps the lines adding up to the new total', () => {
    const scaled = scaleToTotal([line(10000, 'percent', 4000), line(5000, 'percent', 4000), line(6000, 'percent', 4000)], 20000);
    expect(sumPrice(scaled)).toBe(20000);
  });

  it('makes percentage commission follow the amount charged', () => {
    const scaled = scaleToTotal([line(10000, 'percent', 4000), line(5000, 'percent', 4000)], 12000);
    expect(scaled.map((i) => i.pricePaise)).toEqual([8000, 4000]);
    expect(sumCommission(scaled)).toBe(4800);
  });

  it('leaves fixed commission alone', () => {
    const scaled = scaleToTotal([line(10000, 'fixed_per_service', 3000)], 8000);
    expect(scaled[0].pricePaise).toBe(8000);
    expect(scaled[0].commissionPaise).toBe(3000);
  });

  it('handles lines that were listed at zero', () => {
    const scaled = scaleToTotal([line(0, 'percent', 5000), line(0, 'percent', 5000)], 1000);
    expect(sumPrice(scaled)).toBe(1000);
  });
});

describe('businessDate', () => {
  it('counts entries after the cutoff toward the same day', () => {
    expect(businessDate(new Date(2026, 11, 31, 21, 30), '04:00')).toBe('2026-12-31');
    expect(businessDate(new Date(2026, 11, 31, 4, 0), '04:00')).toBe('2026-12-31');
  });

  it('counts entries after midnight but before the cutoff toward the previous day', () => {
    expect(businessDate(new Date(2027, 0, 1, 0, 45), '04:00')).toBe('2026-12-31');
    expect(businessDate(new Date(2026, 2, 1, 3, 59), '04:00')).toBe('2026-02-28');
  });
});

describe('money', () => {
  it('formats paise as rupees', () => {
    expect(formatRupees(10000)).toBe('₹100');
    expect(formatRupees(10050)).toBe('₹100.50');
    expect(formatRupees(0)).toBe('₹0');
    expect(formatRupees(12345600)).toBe('₹1,23,456');
  });

  it('parses typed rupee amounts', () => {
    expect(parseRupees('100')).toBe(10000);
    expect(parseRupees(' 99.5 ')).toBe(9950);
    expect(parseRupees('0')).toBe(0);
  });

  it('rejects anything that is not an amount', () => {
    expect(parseRupees('')).toBeNull();
    expect(parseRupees('-5')).toBeNull();
    expect(parseRupees('abc')).toBeNull();
    expect(parseRupees('1.234')).toBeNull();
  });
});

describe('hashPin', () => {
  it('is stable for the same pin and salt, and differs otherwise', async () => {
    const a = await hashPin('1234', 'salt-a');
    expect(await hashPin('1234', 'salt-a')).toBe(a);
    expect(await hashPin('1235', 'salt-a')).not.toBe(a);
    expect(await hashPin('1234', 'salt-b')).not.toBe(a);
  });
});

describe('date ranges', () => {
  it('lists every date in a range, across a month end', () => {
    expect(datesBetween('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
    expect(datesBetween('2026-12-31', '2026-12-31')).toEqual(['2026-12-31']);
  });

  it('finds the start of the month', () => {
    expect(monthStart('2026-12-31')).toBe('2026-12-01');
  });
});

describe('buildReport', () => {
  const person = (id: string, active = true): Staff => ({
    id,
    salonId: 'salon',
    name: id,
    pinSalt: '',
    pinHash: '',
    commissionType: 'percent',
    commissionValue: 4000,
    salaryPaise: 0,
    sortOrder: 0,
    active,
    createdAt: '',
  });
  const bill = (over: Partial<Bill>): Bill => ({
    id: crypto.randomUUID(),
    salonId: 'salon',
    staffId: 'imran',
    deviceId: 'd',
    businessDate: '2026-12-30',
    createdAt: '',
    syncedAt: null,
    paymentMode: 'cash',
    totalPaise: 10000,
    commissionPaise: 4000,
    priceOverridden: false,
    customerPhone: null,
    status: 'active',
    replacesBillId: null,
    cancelledBy: null,
    cancelReason: null,
    cancelledAt: null,
    items: [
      {
        id: 'i',
        serviceId: 'haircut',
        serviceName: 'Haircut',
        serviceNameHi: '',
        pricePaise: 10000,
        commissionType: 'percent',
        commissionValue: 4000,
        commissionPaise: 4000,
      },
    ],
    ...over,
  });

  const staff = [person('imran'), person('sameer'), person('gone', false)];
  const report = buildReport(
    [
      bill({}),
      bill({ paymentMode: 'upi', businessDate: '2026-12-31', staffId: 'sameer', totalPaise: 5000, commissionPaise: 2000 }),
      bill({ status: 'cancelled' }),
      bill({ businessDate: '2026-12-25' }),
    ],
    staff,
    '2026-12-29',
    '2026-12-31',
  );

  it('totals only active bills inside the range', () => {
    expect(report).toMatchObject({ totalPaise: 15000, cashPaise: 10000, upiPaise: 5000, customers: 2 });
  });

  it('has a row for every day, including days with nothing', () => {
    expect(report.byDay).toEqual([
      { date: '2026-12-29', totalPaise: 0, customers: 0 },
      { date: '2026-12-30', totalPaise: 10000, customers: 1 },
      { date: '2026-12-31', totalPaise: 5000, customers: 1 },
    ]);
  });

  it('lists staff by billing, leaving out former staff with no entries', () => {
    expect(report.byStaff.map((r) => [r.name, r.customers, r.billedPaise, r.commissionPaise])).toEqual([
      ['imran', 1, 10000, 4000],
      ['sameer', 1, 5000, 2000],
    ]);
  });

  it('marks the owner row so screens can leave commission out', () => {
    const withOwner = buildReport([bill({ staffId: 'raj', commissionPaise: 0 })], [{ ...person('raj'), isOwner: true }, person('imran')], '2026-12-30', '2026-12-30');
    expect(withOwner.byStaff.map((r) => [r.name, r.isOwner, r.billedPaise])).toEqual([
      ['raj', true, 10000],
      ['imran', false, 0],
    ]);
  });

  it('counts services', () => {
    expect(report.byService).toEqual([{ serviceId: 'haircut', name: 'Haircut', nameHi: '', count: 2, totalPaise: 20000 }]);
  });
});
