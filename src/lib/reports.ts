import type { Bill, Staff } from '../db';
import { datesBetween } from './businessDate';

export interface DayRow {
  date: string;
  totalPaise: number;
  customers: number;
}

export interface StaffRow {
  staffId: string;
  name: string;
  customers: number;
  billedPaise: number;
  commissionPaise: number;
  /** Monthly salary on record. Shown for reference, not prorated to the period. */
  salaryPaise: number;
  /** The owner's own work. Counts toward income, earns no commission. */
  isOwner: boolean;
}

export interface ServiceRow {
  serviceId: string;
  name: string;
  nameHi: string;
  count: number;
  totalPaise: number;
}

export interface Report {
  totalPaise: number;
  cashPaise: number;
  upiPaise: number;
  customers: number;
  /** One row for every day in the range, including days with no entries. */
  byDay: DayRow[];
  /** Staff with entries in the range, plus active staff with none. Highest billing first. */
  byStaff: StaffRow[];
  /** Highest income first. */
  byService: ServiceRow[];
}

/** Adds up the active bills in a date range. Cancelled bills are ignored. */
export function buildReport(bills: Bill[], staff: Staff[], from: string, to: string): Report {
  const active = bills.filter((b) => b.status === 'active' && b.businessDate >= from && b.businessDate <= to);

  const days = new Map<string, DayRow>(datesBetween(from, to).map((date) => [date, { date, totalPaise: 0, customers: 0 }]));
  const staffRows = new Map<string, StaffRow>(
    staff.map((s) => [
      s.id,
      {
        staffId: s.id,
        name: s.name,
        customers: 0,
        billedPaise: 0,
        commissionPaise: 0,
        salaryPaise: s.salaryPaise,
        isOwner: s.isOwner === true,
      },
    ]),
  );
  const services = new Map<string, ServiceRow>();
  const report: Report = { totalPaise: 0, cashPaise: 0, upiPaise: 0, customers: 0, byDay: [], byStaff: [], byService: [] };

  for (const bill of active) {
    report.totalPaise += bill.totalPaise;
    report.customers += 1;
    if (bill.paymentMode === 'cash') report.cashPaise += bill.totalPaise;
    else report.upiPaise += bill.totalPaise;

    const day = days.get(bill.businessDate);
    if (day) {
      day.totalPaise += bill.totalPaise;
      day.customers += 1;
    }

    const row = staffRows.get(bill.staffId);
    if (row) {
      row.customers += 1;
      row.billedPaise += bill.totalPaise;
      row.commissionPaise += bill.commissionPaise;
    }

    for (const item of bill.items) {
      const service = services.get(item.serviceId) ?? {
        serviceId: item.serviceId,
        name: item.serviceName,
        nameHi: item.serviceNameHi,
        count: 0,
        totalPaise: 0,
      };
      service.count += 1;
      service.totalPaise += item.pricePaise;
      services.set(item.serviceId, service);
    }
  }

  const activeStaff = new Set(staff.filter((s) => s.active).map((s) => s.id));
  report.byDay = [...days.values()];
  report.byStaff = [...staffRows.values()]
    .filter((row) => row.customers > 0 || activeStaff.has(row.staffId))
    .sort((a, b) => b.billedPaise - a.billedPaise);
  report.byService = [...services.values()].sort((a, b) => b.totalPaise - a.totalPaise);
  return report;
}
