import { describe, expect, it } from 'vitest';
import { isUsable, licenseState, type License } from './license';

const license = (fields: Partial<License> = {}): License => ({
  salonName: 'Raj Salon',
  plan: 'paid',
  validUntil: '2027-01-31',
  suspended: false,
  ...fields,
});

describe('licenseState', () => {
  it('is fine well before the end date, and always when there is no end date', () => {
    expect(licenseState(license(), '2027-01-10')).toEqual({ kind: 'ok' });
    expect(licenseState(license({ validUntil: null }), '2040-01-01')).toEqual({ kind: 'ok' });
  });

  it('warns during the last week, counting the last day as 0 days left', () => {
    expect(licenseState(license(), '2027-01-24')).toEqual({ kind: 'ending', daysLeft: 7 });
    expect(licenseState(license(), '2027-01-31')).toEqual({ kind: 'ending', daysLeft: 0 });
    expect(licenseState(license(), '2027-01-23')).toEqual({ kind: 'ok' });
  });

  it('stays usable for three days after the end date', () => {
    expect(licenseState(license(), '2027-02-01')).toEqual({ kind: 'grace', daysLeft: 2 });
    expect(licenseState(license(), '2027-02-03')).toEqual({ kind: 'grace', daysLeft: 0 });
    expect(isUsable(licenseState(license(), '2027-02-03'))).toBe(true);
  });

  it('stops after the grace days', () => {
    expect(licenseState(license(), '2027-02-04')).toEqual({ kind: 'expired' });
    expect(isUsable(licenseState(license(), '2027-02-04'))).toBe(false);
  });

  it('stops at once when suspended, whatever the dates say', () => {
    const state = licenseState(license({ suspended: true, validUntil: null }), '2027-01-01');
    expect(state).toEqual({ kind: 'suspended' });
    expect(isUsable(state)).toBe(false);
  });
});
