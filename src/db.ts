import Dexie, { type EntityTable } from 'dexie';

// Local database. This is the source of truth on the device: every screen
// reads and writes here, and a later sync step pushes bills to the server.
// Field names are camelCase versions of the columns in docs/mvp.md.

export type CommissionType = 'percent' | 'fixed_per_service' | 'none';
export type PaymentMode = 'cash' | 'upi';
export type Lang = 'en' | 'hi';

export interface Salon {
  id: string;
  name: string;
  language: Lang;
  /** Entries before this local time count toward the previous business day. "HH:MM". */
  dayCutoffTime: string;
  entryMode: 'staff' | 'owner_only';
  allowPriceOverride: boolean;
  defaultCommissionType: CommissionType;
  /** Basis points for percent (4000 = 40%), paise for fixed_per_service, 0 for none. */
  defaultCommissionValue: number;
  /**
   * Opens the owner screens on this device. A stand-in until real owner
   * login exists. Missing on salons created before owner screens were added.
   */
  ownerPinSalt?: string;
  ownerPinHash?: string;
  /** Usual minutes one customer takes, for queue wait estimates. Missing means the default. */
  avgServiceMinutes?: number;
  createdAt: string;
}

export interface Staff {
  id: string;
  salonId: string;
  name: string;
  pinSalt: string;
  pinHash: string;
  commissionType: CommissionType;
  commissionValue: number;
  salaryPaise: number;
  sortOrder: number;
  active: boolean;
  createdAt: string;
}

export interface Service {
  id: string;
  salonId: string;
  name: string;
  nameHi: string;
  pricePaise: number;
  sortOrder: number;
  active: boolean;
  commissionTypeOverride: CommissionType | null;
  commissionValueOverride: number | null;
}

/** A service line on a bill. Name, price and commission rule are copied at save time. */
export interface BillItem {
  id: string;
  serviceId: string;
  serviceName: string;
  serviceNameHi: string;
  pricePaise: number;
  commissionType: CommissionType;
  commissionValue: number;
  commissionPaise: number;
}

export interface Bill {
  id: string;
  salonId: string;
  staffId: string;
  deviceId: string;
  businessDate: string;
  createdAt: string;
  syncedAt: string | null;
  paymentMode: PaymentMode;
  totalPaise: number;
  commissionPaise: number;
  priceOverridden: boolean;
  customerPhone: string | null;
  status: 'active' | 'cancelled';
  replacesBillId: string | null;
  cancelledBy: string | null;
  cancelReason: string | null;
  cancelledAt: string | null;
  items: BillItem[];
}

/**
 * One closing of a business day. Rows are only ever added: closing again
 * after a reopen adds a new row, and the latest row for a date decides
 * whether that day is closed.
 */
export interface DayClose {
  id: string;
  salonId: string;
  businessDate: string;
  expectedCashPaise: number;
  countedCashPaise: number;
  upiTotalPaise: number;
  note: string;
  closedAt: string;
  reopenedAt: string | null;
  syncedAt: string | null;
}

export type QueueStatus = 'waiting' | 'serving' | 'done' | 'left';

/** A walk-in customer waiting their turn. Tokens restart at 1 each business day. */
export interface QueueEntry {
  id: string;
  salonId: string;
  businessDate: string;
  token: number;
  name: string;
  phone: string | null;
  /** The staff member the customer asked for, or null for anyone. */
  preferredStaffId: string | null;
  status: QueueStatus;
  joinedAt: string;
  /** Who is serving, set when the customer is called. */
  staffId: string | null;
  startedAt: string | null;
  /** When the customer was billed, or left without being served. */
  finishedAt: string | null;
  billId: string | null;
  syncedAt: string | null;
}

export const db = new Dexie('kainchi') as Dexie & {
  salon: EntityTable<Salon, 'id'>;
  staff: EntityTable<Staff, 'id'>;
  services: EntityTable<Service, 'id'>;
  bills: EntityTable<Bill, 'id'>;
  dayCloses: EntityTable<DayClose, 'id'>;
  queueEntries: EntityTable<QueueEntry, 'id'>;
};

db.version(1).stores({
  salon: 'id',
  staff: 'id, salonId',
  services: 'id, salonId',
  bills: 'id, businessDate, [staffId+businessDate]',
});

db.version(2).stores({
  dayCloses: 'id, businessDate',
});

db.version(3).stores({
  queueEntries: 'id, businessDate',
});

const DEVICE_KEY = 'kainchi.deviceId';

/** A stable ID for this browser install, recorded on every bill. */
export function getDeviceId(): string {
  let id = localStorage.getItem(DEVICE_KEY);
  if (!id) {
    id = crypto.randomUUID();
    localStorage.setItem(DEVICE_KEY, id);
  }
  return id;
}
