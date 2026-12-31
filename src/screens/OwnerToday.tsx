import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import {
  Banknote,
  ChartColumn,
  ChevronLeft,
  ChevronRight,
  Lock,
  LockOpen,
  Pencil,
  Plus,
  QrCode,
  ReceiptIndianRupee,
  Settings as SettingsIcon,
  Users,
} from 'lucide-react';
import { db, type Bill, type Salon } from '../db';
import { currentLang, localName } from '../i18n';
import { businessDate, shiftDate, toLocalDate } from '../lib/businessDate';
import { latestClose, reopenDay } from '../lib/dayClose';
import { formatRupees } from '../lib/money';
import { licenseState, localToday } from '../lib/license';
import { queueFor } from '../lib/queue';
import { useSyncStatus } from '../lib/sync';
import { Avatar, BackButton, EmptyState, Hero, ModeIcon, Notice, Screen, SectionTitle, btnDark, btnQuiet, btnSecondary, card } from '../ui';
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
  onQueue: () => void;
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
  const waiting = useLiveQuery(
    async () => (await queueFor(today)).filter((e) => e.status === 'waiting').length,
    [today],
  );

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

  // The owner hears about a plan that is ending before the app stops, not after.
  const license = useSyncStatus().account?.license;
  const plan = license ? licenseState(license, localToday()) : null;
  const planNotice =
    plan?.kind === 'ending'
      ? plan.daysLeft === 0
        ? t('access.endingToday')
        : t('access.ending', { count: plan.daysLeft })
      : plan?.kind === 'grace'
        ? plan.daysLeft === 0
          ? t('access.graceToday')
          : t('access.grace', { count: plan.daysLeft })
        : null;

  const roundButton =
    'flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-ink/5 transition active:bg-canvas disabled:opacity-30';
  const topBilled = Math.max(1, ...staffRows.map((row) => row.billed));

  return (
    <Screen>
      <header className="mb-5 flex items-center gap-3">
        <BackButton label={t('entry.exit')} onClick={onExit} />
        <p className="min-w-0 flex-1 truncate text-lg font-semibold tracking-tight">{salon.name}</p>
        <button type="button" aria-label={t('owner.settings')} className={roundButton} onClick={props.onSettings}>
          <SettingsIcon aria-hidden="true" className="h-5 w-5" />
        </button>
      </header>

      {planNotice && (
        <div className="mb-4">
          <Notice tone="warn" role="status">
            {planNotice}
          </Notice>
        </div>
      )}

      <div className="mb-4 flex items-center justify-between gap-3">
        <button
          type="button"
          aria-label={t('owner.prevDay')}
          className={roundButton}
          onClick={() => onDate(shiftDate(date, -1))}
        >
          <ChevronLeft aria-hidden="true" className="h-5 w-5" />
        </button>
        <div className="text-center">
          <h1 className="text-2xl font-semibold tracking-tight">{isToday ? t('owner.today') : dateLabel}</h1>
          {isToday && <p className="text-sm text-muted">{dateLabel}</p>}
        </div>
        <button
          type="button"
          aria-label={t('owner.nextDay')}
          className={roundButton}
          disabled={isToday}
          onClick={() => onDate(shiftDate(date, 1))}
        >
          <ChevronRight aria-hidden="true" className="h-5 w-5" />
        </button>
      </div>

      <div className="mb-4">
        <Hero
          label={t('owner.total')}
          amount={formatRupees(total)}
          amountTestId="owner-total"
          stats={[
            {
              label: t('common.cash'),
              value: formatRupees(cash),
              testId: 'owner-cash',
              icon: <Banknote aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
            },
            {
              label: t('common.upi'),
              value: formatRupees(total - cash),
              testId: 'owner-upi',
              icon: <QrCode aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
            },
            {
              label: t('owner.customers'),
              value: String(active.length),
              testId: 'owner-customers',
              icon: <Users aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
            },
          ]}
        />
      </div>

      {closed ? (
        <section className={`${card} mb-4 p-4`}>
          <div className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brass-soft text-brass"
            >
              <Lock className="h-5 w-5" />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-lg font-semibold">{t('owner.closed')}</h2>
              <p className="text-muted">
                {t('close.countedShort')}: {formatRupees(close.countedCashPaise)} ·{' '}
                <span className="font-semibold text-ink" data-testid="closed-difference">
                  {cashDifferenceLabel(t, close.expectedCashPaise, close.countedCashPaise)}
                </span>
              </p>
              {close.note && <p className="mt-1 text-sm text-muted">{close.note}</p>}
            </div>
          </div>
          <button
            type="button"
            className={`${confirmReopen ? btnSecondary : btnQuiet} mt-4 w-full`}
            onClick={() => {
              if (!confirmReopen) return setConfirmReopen(true);
              setConfirmReopen(false);
              void reopenDay(date);
            }}
          >
            <LockOpen aria-hidden="true" className="h-4 w-4" />
            {confirmReopen ? t('owner.reopenConfirm') : t('owner.reopen')}
          </button>
        </section>
      ) : (
        close !== undefined && (
          <div className={`mb-4 grid gap-3 ${isToday ? 'grid-cols-2' : 'grid-cols-1'}`}>
            {isToday && (
              <button type="button" className={`${btnDark} px-3 text-[15px] leading-tight`} onClick={props.onNewEntry}>
                <Plus aria-hidden="true" className="h-5 w-5 shrink-0 text-brass-bright" />
                {t('owner.newEntry')}
              </button>
            )}
            <button type="button" className={`${btnSecondary} px-3 text-[15px] leading-tight`} onClick={props.onCloseDay}>
              <Lock aria-hidden="true" className="h-4 w-4 shrink-0" />
              {t('owner.closeDay')}
            </button>
          </div>
        )
      )}

      {isToday && (
        <button
          type="button"
          className={`${card} mb-3 flex w-full items-center gap-3 p-4 text-left transition duration-150 active:scale-[0.98] active:bg-brand-soft`}
          onClick={props.onQueue}
        >
          <span
            aria-hidden="true"
            className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"
          >
            <Users className="h-5 w-5" />
          </span>
          <span className="min-w-0 flex-1 font-semibold">{t('queue.title')}</span>
          {waiting !== undefined && waiting > 0 && (
            <span className="rounded-full bg-brass-soft px-2.5 py-1 text-xs font-semibold text-brass">
              {t('queue.waiting', { count: waiting })}
            </span>
          )}
          <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
        </button>
      )}

      <button
        type="button"
        className={`${card} mb-7 flex w-full items-center gap-3 p-4 text-left transition duration-150 active:scale-[0.98] active:bg-brand-soft`}
        onClick={props.onReports}
      >
        <span
          aria-hidden="true"
          className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand"
        >
          <ChartColumn className="h-5 w-5" />
        </span>
        <span className="min-w-0 flex-1 font-semibold">{t('owner.reports')}</span>
        <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
      </button>

      <SectionTitle>{t('owner.staffHeading')}</SectionTitle>
      <ul className={`${card} mb-7 divide-y divide-line/70 px-4`}>
        {staffRows.map((row) => (
          <li key={row.staff.id} className="py-3.5">
            <div className="flex items-center gap-3">
              <Avatar name={row.staff.name} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="truncate font-semibold">{row.staff.name}</p>
                  <span className="text-lg font-semibold tabular-nums">{formatRupees(row.billed)}</span>
                </div>
                <p className="text-sm text-muted">
                  {t('owner.customers')}: {row.customers} ·{' '}
                  {row.staff.isOwner
                    ? t('counter.owner')
                    : `${t('owner.commission')}: ${formatRupees(row.commission)}`}
                </p>
              </div>
            </div>
            <span aria-hidden="true" className="mt-2.5 block h-1.5 overflow-hidden rounded-full bg-ink/6">
              <span
                className="block h-full rounded-full bg-linear-to-r from-brand to-brass-bright"
                style={{ width: `${(row.billed / topBilled) * 100}%` }}
              />
            </span>
          </li>
        ))}
      </ul>

      <SectionTitle>{t('owner.entriesHeading')}</SectionTitle>
      {bills && bills.length === 0 && <EmptyState icon={<ReceiptIndianRupee className="h-6 w-6" />} text={t('owner.empty')} />}
      {bills && bills.length > 0 && (
        <ul className={`${card} divide-y divide-line/70 overflow-hidden`}>
          {bills.map((bill) => {
            const services = bill.items
              .map((i) => localName({ name: i.serviceName, nameHi: i.serviceNameHi }))
              .join(', ');
            const cancelled = bill.status === 'cancelled';
            const details = (
              <>
                <ModeIcon mode={bill.paymentMode} muted={cancelled} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-semibold">{services}</span>
                  <span className={`block text-sm ${cancelled ? '' : 'text-muted'}`}>
                    {new Date(bill.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })} ·{' '}
                    {staffName(bill.staffId)} · {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
                  </span>
                  {!cancelled && bill.priceOverridden && (
                    <span className="mt-1.5 inline-flex items-center gap-1 rounded-full bg-warn-soft px-2.5 py-0.5 text-xs font-semibold text-warn">
                      <Pencil aria-hidden="true" className="h-3 w-3" />
                      {t('owner.amountChanged')}
                    </span>
                  )}
                </span>
                <span className="text-lg font-semibold tabular-nums">{formatRupees(bill.totalPaise)}</span>
              </>
            );
            if (cancelled) {
              return (
                <li key={bill.id} className="bg-canvas/60 px-4 py-3.5 text-faint">
                  <div className="flex items-center gap-3 line-through">{details}</div>
                  <p className="mt-1 pl-13 text-sm font-semibold text-muted">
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
                <li key={bill.id} className="flex items-center gap-3 px-4 py-3.5">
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
                  className="flex w-full items-center gap-3 px-4 py-3.5 text-left transition active:bg-brand-soft"
                >
                  {details}
                  <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
                </button>
              </li>
            );
          })}
        </ul>
      )}
    </Screen>
  );
}
