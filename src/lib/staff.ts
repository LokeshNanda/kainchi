import type { Staff } from '../db';

/**
 * The staff row for an owner who also serves customers. It carries no PIN of
 * its own (the owner PIN opens it) and no commission.
 */
export function ownerStaffRow(salonId: string, name: string, sortOrder: number, now: string): Staff {
  return {
    id: crypto.randomUUID(),
    salonId,
    name,
    pinSalt: '',
    pinHash: '',
    commissionType: 'none',
    commissionValue: 0,
    salaryPaise: 0,
    sortOrder,
    active: true,
    isOwner: true,
    createdAt: now,
  };
}
