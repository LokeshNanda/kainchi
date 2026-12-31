import { db, type DayClose, type Salon } from '../db';

/** The most recent closing of a business day, if it was ever closed. */
export async function latestClose(businessDate: string): Promise<DayClose | undefined> {
  const rows = await db.dayCloses.where('businessDate').equals(businessDate).sortBy('closedAt');
  return rows[rows.length - 1];
}

/** A closed day accepts no new entries, undos, corrections or cancellations. */
export async function isDayClosed(businessDate: string): Promise<boolean> {
  const close = await latestClose(businessDate);
  return close !== undefined && close.reopenedAt === null;
}

export interface DayTotals {
  cashPaise: number;
  upiPaise: number;
}

export async function dayTotals(businessDate: string): Promise<DayTotals> {
  const bills = await db.bills.where('businessDate').equals(businessDate).toArray();
  const totals: DayTotals = { cashPaise: 0, upiPaise: 0 };
  for (const bill of bills) {
    if (bill.status !== 'active') continue;
    if (bill.paymentMode === 'cash') totals.cashPaise += bill.totalPaise;
    else totals.upiPaise += bill.totalPaise;
  }
  return totals;
}

/**
 * Closes a business day, recording the cash the owner counted against the
 * cash the entries add up to. Expected cash is the day's cash bills only:
 * it knows nothing about an opening float or money taken out for expenses.
 */
export async function closeDay(input: {
  salon: Salon;
  businessDate: string;
  countedCashPaise: number;
  note: string;
  now?: Date;
}): Promise<DayClose> {
  const now = input.now ?? new Date();
  return db.transaction('rw', db.bills, db.dayCloses, async () => {
    if (await isDayClosed(input.businessDate)) throw new Error('This day is already closed');
    const totals = await dayTotals(input.businessDate);
    const close: DayClose = {
      id: crypto.randomUUID(),
      salonId: input.salon.id,
      businessDate: input.businessDate,
      expectedCashPaise: totals.cashPaise,
      countedCashPaise: input.countedCashPaise,
      upiTotalPaise: totals.upiPaise,
      note: input.note.trim(),
      closedAt: now.toISOString(),
      reopenedAt: null,
      syncedAt: null,
    };
    await db.dayCloses.add(close);
    return close;
  });
}

/** Unlocks a closed day. The closing row is kept, marked with when it was reopened. */
export async function reopenDay(businessDate: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.dayCloses, async () => {
    const close = await latestClose(businessDate);
    if (!close || close.reopenedAt !== null) return false;
    await db.dayCloses.update(close.id, { reopenedAt: now.toISOString(), syncedAt: null });
    return true;
  });
}
