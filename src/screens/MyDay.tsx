import { useEffect, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ReceiptIndianRupee, Undo2, Users, Wallet } from 'lucide-react';
import { db, type Salon, type Staff } from '../db';
import { localName } from '../i18n';
import { canUndo, undoBill } from '../lib/bills';
import { businessDate } from '../lib/businessDate';
import { isDayClosed } from '../lib/dayClose';
import { formatRupees } from '../lib/money';
import { Avatar, EmptyState, ModeIcon, Screen, TopBar, card } from '../ui';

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
    <Screen>
      <TopBar
        title={staff.name}
        backLabel={t('common.back')}
        onBack={onBack}
        right={<Avatar name={staff.name} />}
      />

      <dl className="mb-6 space-y-3">
        {showCommission && (
          <div className="relative overflow-hidden rounded-[28px] bg-linear-to-br from-brand to-brand-deep p-5 text-white shadow-lift">
            <span
              aria-hidden="true"
              className="pointer-events-none absolute -right-12 -top-20 h-52 w-52 rounded-full bg-brass-bright/25 blur-3xl"
            />
            <dt className="relative flex items-center gap-2 text-sm font-medium text-white/75">
              <Wallet aria-hidden="true" className="h-4 w-4 text-brass-bright" />
              {t('myDay.earned')}
            </dt>
            <dd className="relative mt-1 text-5xl font-semibold tracking-tight tabular-nums">{formatRupees(earned)}</dd>
          </div>
        )}
        <div className="grid grid-cols-2 gap-3">
          <Stat icon={<Users aria-hidden="true" className="h-4 w-4" />} label={t('myDay.customers')} value={String(active.length)} />
          <Stat icon={<ReceiptIndianRupee aria-hidden="true" className="h-4 w-4" />} label={t('myDay.billed')} value={formatRupees(billed)} />
        </div>
      </dl>

      {bills && bills.length === 0 && (
        <EmptyState icon={<ReceiptIndianRupee className="h-6 w-6" />} text={t('myDay.empty')} />
      )}

      {bills && bills.length > 0 && (
        <ul className={`${card} divide-y divide-line/70 px-4`}>
          {bills.map((bill) => {
            const cancelled = bill.status === 'cancelled';
            return (
              <li key={bill.id} className="flex items-center gap-3 py-3.5">
                <ModeIcon mode={bill.paymentMode} muted={cancelled} />
                <div className={`min-w-0 flex-1 ${cancelled ? 'text-faint line-through' : ''}`}>
                  <p className="truncate font-semibold">
                    {bill.items.map((i) => localName({ name: i.serviceName, nameHi: i.serviceNameHi })).join(', ')}
                  </p>
                  <p className={`text-sm ${cancelled ? '' : 'text-muted'}`}>
                    {new Date(bill.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ·{' '}
                    {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
                  </p>
                </div>
                {cancelled ? (
                  <span className="rounded-full bg-ink/6 px-2.5 py-1 text-xs font-semibold text-muted">
                    {t('myDay.cancelled')}
                  </span>
                ) : (
                  <>
                    {!locked && canUndo(bill, staff.id, now) && (
                      <button
                        type="button"
                        className="flex min-h-11 items-center gap-1.5 rounded-full bg-danger-soft px-3.5 text-sm font-semibold text-danger"
                        onClick={() => void undoBill(bill.id, staff.id)}
                      >
                        <Undo2 aria-hidden="true" className="h-4 w-4" />
                        {t('common.undo')}
                      </button>
                    )}
                    <span className="text-lg font-semibold tabular-nums">{formatRupees(bill.totalPaise)}</span>
                  </>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Screen>
  );
}

function Stat({ icon, label, value }: { icon: ReactNode; label: string; value: string }) {
  return (
    <div className={`${card} p-4`}>
      <dt className="flex items-center gap-1.5 text-sm text-muted">
        {icon}
        {label}
      </dt>
      <dd className="mt-1 text-2xl font-semibold tracking-tight tabular-nums">{value}</dd>
    </div>
  );
}
