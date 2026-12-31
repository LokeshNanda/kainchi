import { db, getDeviceId, type Bill, type PaymentMode, type Salon, type Service, type Staff } from '../db';
import { businessDate } from './businessDate';
import { buildItems, scaleToTotal, sumCommission, sumPrice } from './commission';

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
  await db.bills.add(bill);
  return bill;
}

export function canUndo(bill: Bill, staffId: string, now: Date = new Date()): boolean {
  return (
    bill.status === 'active' &&
    bill.staffId === staffId &&
    now.getTime() - new Date(bill.createdAt).getTime() <= UNDO_WINDOW_MS
  );
}

/**
 * Cancels a staff member's own recent entry. The bill is kept and marked
 * cancelled, never deleted. Returns false if it can no longer be undone.
 */
export async function undoBill(billId: string, staffId: string, now: Date = new Date()): Promise<boolean> {
  return db.transaction('rw', db.bills, async () => {
    const bill = await db.bills.get(billId);
    if (!bill || !canUndo(bill, staffId, now)) return false;
    await db.bills.update(billId, {
      status: 'cancelled',
      cancelledBy: staffId,
      cancelReason: 'undo',
      cancelledAt: now.toISOString(),
      syncedAt: null,
    });
    return true;
  });
}
