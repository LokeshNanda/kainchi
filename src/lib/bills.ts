import { db, getDeviceId, type Bill, type PaymentMode, type Salon, type Service, type Staff } from '../db';
import { businessDate } from './businessDate';
import { buildItems, scaleToTotal, sumCommission, sumPrice } from './commission';
import { isDayClosed } from './dayClose';
import { reopenForBill } from './queue';

/** Thrown when an entry is added to, or changed on, a day the owner has closed. */
export class DayClosedError extends Error {
  constructor() {
    super('This day is closed');
    this.name = 'DayClosedError';
  }
}

/** Staff can undo their own entry for this long. After that only the owner can correct it. */
export const UNDO_WINDOW_MS = 2 * 60 * 1000;

export interface NewBillInput {
  salon: Salon;
  staff: Staff;
  services: Service[];
  paymentMode: PaymentMode;
  /** Set when the amount charged differs from the listed prices. */
  overrideTotalPaise?: number | null;
  customerPhone?: string | null;
  now?: Date;
}

export async function createBill(input: NewBillInput): Promise<Bill> {
  const { salon, staff, services, paymentMode } = input;
  if (services.length === 0) throw new Error('A bill needs at least one service');
  const now = input.now ?? new Date();

  let items = buildItems(staff, services);
  const listedTotal = sumPrice(items);
  const override = input.overrideTotalPaise;
  const priceOverridden = override != null && override !== listedTotal;
  if (priceOverridden) items = scaleToTotal(items, override);

  const bill: Bill = {
    id: crypto.randomUUID(),
    salonId: salon.id,
    staffId: staff.id,
    deviceId: getDeviceId(),
    businessDate: businessDate(now, salon.dayCutoffTime),
    createdAt: now.toISOString(),
    syncedAt: null,
    paymentMode,
    totalPaise: sumPrice(items),
    commissionPaise: sumCommission(items),
    priceOverridden,
    customerPhone: input.customerPhone?.trim() || null,
    status: 'active',
    replacesBillId: null,
    cancelledBy: null,
    cancelReason: null,
    cancelledAt: null,
    items,
  };
  await db.transaction('rw', db.bills, db.dayCloses, async () => {
    if (await isDayClosed(bill.businessDate)) throw new DayClosedError();
    await db.bills.add(bill);
  });
  return bill;
}

export function canUndo(bill: Bill, staffId: string, now: Date = new Date()): boolean {
  return (
    bill.status === 'active' &&
    bill.staffId === staffId &&
    // An owner's correction is not the staff member's to undo.
    bill.replacesBillId === null &&
    now.getTime() - new Date(bill.createdAt).getTime() <= UNDO_WINDOW_MS
  );
}

/**
 * Cancels a staff member's own recent entry. The bill is kept and marked
 * cancelled, never deleted. Returns false if it can no longer be undone.
 */
export async function undoBill(billId: string, staffId: string, now: Date = new Date()): Promise<boolean> {
  const undone = await db.transaction('rw', db.bills, db.dayCloses, async () => {
    const bill = await db.bills.get(billId);
    if (!bill || !canUndo(bill, staffId, now)) return false;
    if (await isDayClosed(bill.businessDate)) return false;
    await db.bills.update(billId, {
      status: 'cancelled',
      cancelledBy: staffId,
      cancelReason: 'undo',
      cancelledAt: now.toISOString(),
      syncedAt: null,
    });
    return true;
  });
  // The customer this bill was for is being served again, not finished.
  if (undone) await reopenForBill(billId);
  return undone;
}

/** Recorded as cancelledBy when the owner cancels or corrects an entry. */
export const OWNER = 'owner';

/** Owner cancels an entry. The bill is kept and marked cancelled. Returns false if it was not active. */
export async function cancelBill(billId: string, reason: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.bills, db.dayCloses, async () => {
    const bill = await db.bills.get(billId);
    if (!bill || bill.status !== 'active') return false;
    if (await isDayClosed(bill.businessDate)) return false;
    await db.bills.update(billId, {
      status: 'cancelled',
      cancelledBy: OWNER,
      cancelReason: reason.trim(),
      cancelledAt: now.toISOString(),
      syncedAt: null,
    });
    return true;
  });
}

export interface CorrectionInput {
  original: Bill;
  staff: Staff;
  services: Service[];
  paymentMode: PaymentMode;
  totalPaise: number;
  now?: Date;
}

/**
 * Owner corrects an entry. The original is cancelled and a new bill that
 * points back to it takes its place on the same business day.
 *
 * If the staff member and the services are unchanged, the original lines are
 * kept, so the prices and commission rates from the day of the sale still
 * apply. Otherwise the lines are rebuilt from current prices and rates.
 */
export async function correctBill(input: CorrectionInput): Promise<Bill> {
  const { original, staff, services, paymentMode, totalPaise } = input;
  if (services.length === 0) throw new Error('A bill needs at least one service');
  const now = input.now ?? new Date();

  const before = original.items.map((i) => i.serviceId).sort();
  const after = services.map((s) => s.id).sort();
  const sameLines = staff.id === original.staffId && before.join() === after.join();

  let items = sameLines
    ? original.items.map((item) => ({ ...item, id: crypto.randomUUID() }))
    : buildItems(staff, services);
  const amountChanged = totalPaise !== sumPrice(items);
  if (amountChanged) items = scaleToTotal(items, totalPaise);

  const bill: Bill = {
    id: crypto.randomUUID(),
    salonId: original.salonId,
    staffId: staff.id,
    deviceId: getDeviceId(),
    businessDate: original.businessDate,
    createdAt: original.createdAt,
    syncedAt: null,
    paymentMode,
    totalPaise: sumPrice(items),
    commissionPaise: sumCommission(items),
    priceOverridden: amountChanged || (sameLines && original.priceOverridden),
    customerPhone: original.customerPhone,
    status: 'active',
    replacesBillId: original.id,
    cancelledBy: null,
    cancelReason: null,
    cancelledAt: null,
    items,
  };

  await db.transaction('rw', db.bills, db.dayCloses, async () => {
    const current = await db.bills.get(original.id);
    if (!current || current.status !== 'active') throw new Error('This entry can no longer be corrected');
    if (await isDayClosed(original.businessDate)) throw new DayClosedError();
    await db.bills.update(original.id, {
      status: 'cancelled',
      cancelledBy: OWNER,
      cancelReason: 'corrected',
      cancelledAt: now.toISOString(),
      syncedAt: null,
    });
    await db.bills.add(bill);
  });
  return bill;
}
