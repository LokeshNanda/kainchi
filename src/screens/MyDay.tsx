import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Salon, type Staff } from '../db';
import { localName } from '../i18n';
import { canUndo, undoBill } from '../lib/bills';
import { businessDate } from '../lib/businessDate';
import { isDayClosed } from '../lib/dayClose';
import { formatRupees } from '../lib/money';

interface Props {
  salon: Salon;
  staff: Staff;
  /** True when only the owner enters bills, so staff can look but not undo. */
  readOnly?: boolean;
  onBack: () => void;
}

export default function MyDay({ salon, staff, readOnly = false, onBack }: Props) {
  const { t } = useTranslation();
  // Re-render periodically so the Undo button disappears when its window closes.
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 10_000);
    return () => clearInterval(id);
  }, []);

  const today = businessDate(now, salon.dayCutoffTime);
  const bills = useLiveQuery(
    async () => {
      const rows = await db.bills.where('[staffId+businessDate]').equals([staff.id, today]).toArray();
      return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    [staff.id, today],
  );

  const dayClosed = useLiveQuery(() => isDayClosed(today), [today]) ?? false;
  const locked = readOnly || dayClosed;

  const active = (bills ?? []).filter((b) => b.status === 'active');
  const billed = active.reduce((sum, b) => sum + b.totalPaise, 0);
  const earned = active.reduce((sum, b) => sum + b.commissionPaise, 0);
  const showCommission = staff.commissionType !== 'none' || earned > 0;

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center justify-between gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onBack}>
          ‹ {t('common.back')}
        </button>
        <p className="truncate text-lg font-bold">{staff.name}</p>
      </header>

      <dl className={`mb-5 grid gap-3 ${showCommission ? 'grid-cols-3' : 'grid-cols-2'}`}>
        <Stat label={t('myDay.customers')} value={String(active.length)} />
        <Stat label={t('myDay.billed')} value={formatRupees(billed)} />
        {showCommission && <Stat label={t('myDay.earned')} value={formatRupees(earned)} />}
      </dl>

      {bills && bills.length === 0 && <p className="py-10 text-center text-stone-500">{t('myDay.empty')}</p>}

      <ul className="space-y-2">
        {bills?.map((bill) => {
          const cancelled = bill.status === 'cancelled';
          return (
            <li key={bill.id} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
              <div className={`min-w-0 flex-1 ${cancelled ? 'text-stone-400 line-through' : ''}`}>
                <p className="truncate font-semibold">
                  {bill.items.map((i) => localName({ name: i.serviceName, nameHi: i.serviceNameHi })).join(', ')}
                </p>
                <p className="text-sm text-stone-500">
                  {new Date(bill.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ·{' '}
                  {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
                </p>
              </div>
              {cancelled ? (
                <span className="text-sm font-semibold text-stone-500">{t('myDay.cancelled')}</span>
              ) : (
                <>
                  {!locked && canUndo(bill, staff.id, now) && (
                    <button
                      type="button"
                      className="rounded-lg border border-stone-300 px-3 py-2 font-semibold text-red-700"
                      onClick={() => void undoBill(bill.id, staff.id)}
                    >
                      {t('common.undo')}
                    </button>
                  )}
                  <span className="text-lg font-bold">{formatRupees(bill.totalPaise)}</span>
                </>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-white p-3 text-center shadow-sm">
      <dt className="text-sm text-stone-600">{label}</dt>
      <dd className="text-2xl font-bold">{value}</dd>
    </div>
  );
}
