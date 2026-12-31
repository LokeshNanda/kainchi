import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type Salon } from '../db';
import { currentLang, localName } from '../i18n';
import { businessDate, shiftDate, toLocalDate } from '../lib/businessDate';
import { latestClose, reopenDay } from '../lib/dayClose';
import { formatRupees } from '../lib/money';
import { cashDifferenceLabel } from './CloseDay';

interface Props {
  salon: Salon;
  /** The business day being viewed, "YYYY-MM-DD". */
  date: string;
  onDate: (date: string) => void;
  onCorrect: (bill: Bill) => void;
  onNewEntry: () => void;
  onCloseDay: () => void;
  onSettings: () => void;
  onReports: () => void;
  onExit: () => void;
}

export default function OwnerToday(props: Props) {
  const { salon, date, onDate, onCorrect, onExit } = props;
  const { t } = useTranslation();
  const today = businessDate(new Date(), salon.dayCutoffTime);
  const isToday = date === today;

  const bills = useLiveQuery(
    async () => {
      const rows = await db.bills.where('businessDate').equals(date).toArray();
      return rows.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
    },
    [date],
  );
  // Includes inactive staff, who may still have entries on past days.
  const staff = useLiveQuery(() => db.staff.where('salonId').equals(salon.id).sortBy('sortOrder'), [salon.id]);

  // null once loaded and never closed, so "still loading" and "open" are told apart.
  const close = useLiveQuery(async () => (await latestClose(date)) ?? null, [date]);
  const closed = close != null && close.reopenedAt === null;
  const [confirmReopen, setConfirmReopen] = useState(false);

  const active = (bills ?? []).filter((b) => b.status === 'active');
  const sum = (rows: Bill[], pick: (b: Bill) => number) => rows.reduce((total, b) => total + pick(b), 0);
  const total = sum(active, (b) => b.totalPaise);
  const cash = sum(
    active.filter((b) => b.paymentMode === 'cash'),
    (b) => b.totalPaise,
  );
  const staffName = (id: string) => staff?.find((s) => s.id === id)?.name ?? '';
  const staffRows = (staff ?? [])
    .map((s) => {
      const own = active.filter((b) => b.staffId === s.id);
      return {
        staff: s,
        customers: own.length,
        billed: sum(own, (b) => b.totalPaise),
        commission: sum(own, (b) => b.commissionPaise),
      };
    })
    .filter((row) => row.staff.active || row.customers > 0);

  const dateLabel = toLocalDate(date).toLocaleDateString(currentLang() === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center justify-between gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onExit}>
          ‹ {t('entry.exit')}
        </button>
        <p className="min-w-0 flex-1 truncate text-center font-semibold text-stone-600">{salon.name}</p>
        <button
          type="button"
          className="rounded-full border border-stone-300 bg-white px-4 py-2 font-semibold"
          onClick={props.onSettings}
        >
          {t('owner.settings')}
        </button>
      </header>

      <div className="mb-4 flex items-center justify-between">
        <button
          type="button"
          aria-label={t('owner.prevDay')}
          className="h-12 w-12 rounded-full bg-white text-2xl shadow-sm"
          onClick={() => onDate(shiftDate(date, -1))}
        >
          ‹
        </button>
        <div className="text-center">
          <h1 className="text-2xl font-bold">{isToday ? t('owner.today') : dateLabel}</h1>
          {isToday && <p className="text-stone-600">{dateLabel}</p>}
        </div>
        <button
          type="button"
          aria-label={t('owner.nextDay')}
          className="h-12 w-12 rounded-full bg-white text-2xl shadow-sm disabled:opacity-30"
          disabled={isToday}
          onClick={() => onDate(shiftDate(date, 1))}
        >
          ›
        </button>
      </div>

      <section className="mb-5 rounded-2xl bg-teal-700 p-5 text-white">
        <p className="text-teal-100">{t('owner.total')}</p>
        <p className="text-5xl font-bold" data-testid="owner-total">
          {formatRupees(total)}
        </p>
        <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
          <Tile label={t('common.cash')} value={formatRupees(cash)} testId="owner-cash" />
          <Tile label={t('common.upi')} value={formatRupees(total - cash)} testId="owner-upi" />
          <Tile label={t('owner.customers')} value={String(active.length)} testId="owner-customers" />
        </dl>
      </section>

      {closed ? (
        <section className="mb-5 rounded-2xl border-2 border-stone-300 bg-white p-4">
          <h2 className="text-lg font-bold">{t('owner.closed')}</h2>
          <p className="text-stone-700">
            {t('close.countedShort')}: {formatRupees(close.countedCashPaise)} ·{' '}
            <span data-testid="closed-difference">
              {cashDifferenceLabel(t, close.expectedCashPaise, close.countedCashPaise)}
            </span>
          </p>
          {close.note && <p className="text-stone-600">{close.note}</p>}
          <button
            type="button"
            className="mt-3 rounded-xl border-2 border-stone-300 px-4 py-2 font-semibold text-stone-700"
            onClick={() => {
              if (!confirmReopen) return setConfirmReopen(true);
              setConfirmReopen(false);
              void reopenDay(date);
            }}
          >
            {confirmReopen ? t('owner.reopenConfirm') : t('owner.reopen')}
          </button>
        </section>
      ) : (
        close !== undefined && (
          <div className="mb-5 grid grid-cols-2 gap-3">
            {isToday ? (
              <button
                type="button"
                className="rounded-xl bg-stone-800 py-3 font-semibold text-white"
                onClick={props.onNewEntry}
              >
                + {t('owner.newEntry')}
              </button>
            ) : (
              <span />
            )}
            <button
              type="button"
              className="rounded-xl border-2 border-teal-700 bg-white py-3 font-semibold text-teal-800"
              onClick={props.onCloseDay}
            >
              {t('owner.closeDay')}
            </button>
          </div>
        )
      )}

      <button
        type="button"
        className="mb-5 w-full rounded-xl bg-white py-3 font-semibold text-teal-800 shadow-sm"
        onClick={props.onReports}
      >
        {t('owner.reports')} ›
      </button>

      <h2 className="mb-2 text-lg font-semibold">{t('owner.staffHeading')}</h2>
      <ul className="mb-5 space-y-2">
        {staffRows.map((row) => (
          <li key={row.staff.id} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
            <div className="min-w-0 flex-1">
              <p className="truncate text-lg font-semibold">{row.staff.name}</p>
              <p className="text-sm text-stone-600">
                {t('owner.customers')}: {row.customers} · {t('owner.commission')}: {formatRupees(row.commission)}
              </p>
            </div>
            <span className="text-xl font-bold">{formatRupees(row.billed)}</span>
          </li>
        ))}
      </ul>

      <h2 className="mb-2 text-lg font-semibold">{t('owner.entriesHeading')}</h2>
      {bills && bills.length === 0 && <p className="py-8 text-center text-stone-500">{t('owner.empty')}</p>}
      <ul className="space-y-2">
        {bills?.map((bill) => {
          const services = bill.items
            .map((i) => localName({ name: i.serviceName, nameHi: i.serviceNameHi }))
            .join(', ');
          const details = (
            <>
              <span className="min-w-0 flex-1">
                <span className="block truncate font-semibold">{services}</span>
                <span className="block text-sm text-stone-500">
                  {new Date(bill.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ·{' '}
                  {staffName(bill.staffId)} · {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
                </span>
                {bill.status === 'active' && bill.priceOverridden && (
                  <span className="mt-1 inline-block rounded-full bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-900">
                    {t('owner.amountChanged')}
                  </span>
                )}
              </span>
              <span className="text-lg font-bold">{formatRupees(bill.totalPaise)}</span>
            </>
          );
          if (bill.status === 'cancelled') {
            return (
              <li key={bill.id} className="rounded-xl bg-stone-100 p-3 text-stone-400">
                <div className="flex items-center gap-3 line-through">{details}</div>
                <p className="mt-1 text-sm font-semibold text-stone-500">
                  {bill.cancelReason === 'corrected'
                    ? t('owner.corrected')
                    : bill.cancelReason && bill.cancelReason !== 'undo'
                      ? `${t('owner.cancelled')}: ${bill.cancelReason}`
                      : t('owner.cancelled')}
                </p>
              </li>
            );
          }
          if (closed) {
            // A closed day is locked: entries are shown but cannot be opened for correction.
            return (
              <li key={bill.id} className="flex items-center gap-3 rounded-xl bg-white p-3 shadow-sm">
                {details}
              </li>
            );
          }
          return (
            <li key={bill.id}>
              <button
                type="button"
                aria-label={`${services} ${formatRupees(bill.totalPaise)}`}
                onClick={() => onCorrect(bill)}
                className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left shadow-sm active:bg-stone-100"
              >
                {details}
                <span aria-hidden="true" className="text-xl text-stone-400">
                  ›
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Tile({ label, value, testId }: { label: string; value: string; testId: string }) {
  return (
    <div className="rounded-xl bg-teal-800/60 p-2">
      <dt className="text-sm text-teal-100">{label}</dt>
      <dd className="text-xl font-bold" data-testid={testId}>
        {value}
      </dd>
    </div>
  );
}
