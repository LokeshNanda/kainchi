import { describe, expect, it } from 'vitest';
import type { BillItem } from '../db';
import { businessDate } from './businessDate';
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
