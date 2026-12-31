import Dexie, { type EntityTable } from 'dexie';

// Local database. This is the source of truth on the device: every screen
// reads and writes here, and a later sync step pushes bills to the server.
// Field names are camelCase versions of the columns in docs/mvp.md.

export type CommissionType = 'percent' | 'fixed_per_service' | 'none';
export type PaymentMode = 'cash' | 'upi';
export type Lang = 'en' | 'hi';

/**
 * Present on every synced row. 1 means the row has local changes the server
 * has not seen. It is set automatically on every local write (see the hooks
 * at the end of this file), so code that writes rows never touches it.
 */
export interface SyncMeta {
  dirty?: 0 | 1;
}

export interface Salon extends SyncMeta {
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
  /** The hard-to-guess part of the customer link, /q/<slug>. Set once the owner signs in. */
  publicSlug?: string;
  /** Show prices beside services on the customer link. Off unless the owner turns it on. */
  showPricesOnLink?: boolean;
  createdAt: string;
}

export interface Staff extends SyncMeta {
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
  /**
   * This row is the owner, who also serves customers. At most one per salon.
   * The owner earns no commission, signs in with the owner PIN (pinSalt and
   * pinHash are empty and never read), and is left out of the commission share.
   */
  isOwner?: boolean;
  /**
   * The business date this person is away for (a break, or a day off). They
   * are away only while it equals today, so it wears off when the day ends.
   */
  awayDate?: string | null;
  createdAt: string;
}

export interface Service extends SyncMeta {
  id: string;
  salonId: string;
  name: string;
  nameHi: string;
  pricePaise: number;
  sortOrder: number;
  active: boolean;
  commissionTypeOverride: CommissionType | null;
  commissionValueOverride: number | null;
  /** The owner's guess at how long this service takes, for queue wait estimates. */
  durationMinutes?: number;
  /** How long it has really taken, worked out from timed visits. See learnedTimes in lib/queue. */
  learnedMinutes?: number;
  /** How many timed visits learnedMinutes rests on. */
  learnedSamples?: number;
  /** The owner wants durationMinutes used even when visits have been timed. */
  fixedDuration?: boolean;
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

export interface Bill extends SyncMeta {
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
export interface DayClose extends SyncMeta {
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
export interface QueueEntry extends SyncMeta {
  id: string;
  salonId: string;
  businessDate: string;
  token: number;
  name: string;
  phone: string | null;
  /** The staff member the customer asked for, or null for anyone. */
  preferredStaffId: string | null;
  /** Services the customer said they want. A hint for the wait estimate and the bill, not an order. */
  serviceIds?: string[];
  status: QueueStatus;
  joinedAt: string;
  /** Who is serving, set when the customer is called. */
  staffId: string | null;
  startedAt: string | null;
  /** When the customer was billed, or left without being served. */
  finishedAt: string | null;
  billId: string | null;
  /**
   * When the customer was called and was not there. They keep their token but
   * are passed over and left out of wait estimates until someone takes them.
   */
  missedAt?: string | null;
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

/** Every table that syncs to the server. */
export const SYNCED_TABLES = ['salon', 'staff', 'services', 'bills', 'dayCloses', 'queueEntries'] as const;
export type SyncedTable = (typeof SYNCED_TABLES)[number];

db.version(4)
  .stores({
    salon: 'id, dirty',
    staff: 'id, salonId, dirty',
    services: 'id, salonId, dirty',
    bills: 'id, businessDate, [staffId+businessDate], dirty',
    dayCloses: 'id, businessDate, dirty',
    queueEntries: 'id, businessDate, dirty',
  })
  .upgrade(async (tx) => {
    // Nothing on this device has been sent to a server yet.
    for (const name of SYNCED_TABLES) await tx.table(name).toCollection().modify({ dirty: 1 });
  });

// Writes made while applying server data carry this mark on their transaction
// and are left alone by the hooks below.
const REMOTE = Symbol('remote write');
type Marked = { [REMOTE]?: boolean };

let onLocalChange: (() => void) | null = null;

/** Registers the function called after any local write, so sync can push soon after. */
export function setLocalChangeListener(listener: (() => void) | null): void {
  onLocalChange = listener;
}

for (const name of SYNCED_TABLES) {
  const table = db.table(name);
  table.hook('creating', (_key, row: SyncMeta, tx) => {
    if ((tx as Marked)[REMOTE]) return;
    row.dirty = 1;
    onLocalChange?.();
  });
  table.hook('updating', (changes, _key, _row, tx) => {
    if ((tx as Marked)[REMOTE]) return;
    onLocalChange?.();
    return 'dirty' in changes ? undefined : { dirty: 1 };
  });
}

/** Runs writes that come from the server, or that record a completed push, without marking rows dirty. */
export function remoteWrite<T>(tables: SyncedTable[], work: () => Promise<T>): Promise<T> {
  return db.transaction('rw', tables, async (tx) => {
    (tx as Marked)[REMOTE] = true;
    return work();
  });
}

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
