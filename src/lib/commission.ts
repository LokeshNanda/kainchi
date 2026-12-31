import type { BillItem, CommissionType, Service, Staff } from '../db';
import { parseRupees } from './money';

export interface CommissionRule {
  type: CommissionType;
  /** Basis points for percent, paise for fixed_per_service. */
  value: number;
}

/**
 * A service's own rule replaces the staff member's default when it has one.
 * The owner never earns commission, whatever the service says.
 */
export function ruleFor(
  staff: Pick<Staff, 'commissionType' | 'commissionValue' | 'isOwner'>,
  service: Pick<Service, 'commissionTypeOverride' | 'commissionValueOverride'>,
): CommissionRule {
  if (staff.isOwner) return { type: 'none', value: 0 };
  if (service.commissionTypeOverride !== null) {
    return { type: service.commissionTypeOverride, value: service.commissionValueOverride ?? 0 };
  }
  return { type: staff.commissionType, value: staff.commissionValue };
}

export function commissionPaise(rule: CommissionRule, pricePaise: number): number {
  switch (rule.type) {
    case 'percent':
      return Math.round((pricePaise * rule.value) / 10000);
    case 'fixed_per_service':
      return rule.value;
    case 'none':
      return 0;
  }
}

/** Builds the bill lines for the chosen services, copying price and commission rule. */
export function buildItems(staff: Staff, services: Service[]): BillItem[] {
  return services.map((service) => {
    const rule = ruleFor(staff, service);
    return {
      id: crypto.randomUUID(),
      serviceId: service.id,
      serviceName: service.name,
      serviceNameHi: service.nameHi,
      pricePaise: service.pricePaise,
      commissionType: rule.type,
      commissionValue: rule.value,
      commissionPaise: commissionPaise(rule, service.pricePaise),
    };
  });
}

/**
 * Spreads an overridden bill total across the lines in proportion to their
 * listed prices, then recalculates commission. Percentage commission follows
 * the amount actually charged. Fixed per service is unaffected.
 */
export function scaleToTotal(items: BillItem[], newTotalPaise: number): BillItem[] {
  const oldTotal = sumPrice(items);
  let remaining = newTotalPaise;
  return items.map((item, i) => {
    const isLast = i === items.length - 1;
    const price = isLast
      ? remaining
      : oldTotal === 0
        ? 0
        : Math.floor((item.pricePaise * newTotalPaise) / oldTotal);
    remaining -= price;
    return {
      ...item,
      pricePaise: price,
      commissionPaise: commissionPaise({ type: item.commissionType, value: item.commissionValue }, price),
    };
  });
}

export function sumPrice(items: Pick<BillItem, 'pricePaise'>[]): number {
  return items.reduce((sum, item) => sum + item.pricePaise, 0);
}

export function sumCommission(items: Pick<BillItem, 'commissionPaise'>[]): number {
  return items.reduce((sum, item) => sum + item.commissionPaise, 0);
}

/**
 * Reads a commission value typed by the owner: a percentage for percent,
 * rupees for fixed_per_service. Returns storage units (basis points or
 * paise), or null if the text is not valid.
 */
export function parseCommissionInput(type: CommissionType, text: string): number | null {
  if (type === 'none') return 0;
  if (type === 'percent') {
    if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
    const percent = parseFloat(text);
    return percent > 0 && percent <= 100 ? Math.round(percent * 100) : null;
  }
  const paise = parseRupees(text);
  return paise !== null && paise > 0 ? paise : null;
}

/** The text to show in a commission input for a stored value. */
export function commissionInputText(type: CommissionType, value: number): string {
  return type === 'none' ? '' : String(value / 100);
}
