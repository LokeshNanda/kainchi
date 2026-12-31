import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import type { Salon } from '../db';
import { closeDay, dayTotals } from '../lib/dayClose';
import { formatRupees, parseRupees } from '../lib/money';

interface Props {
  salon: Salon;
  /** The business day being closed, "YYYY-MM-DD". */
  date: string;
  onDone: () => void;
}

/** "Cash matches", "Short by ₹20" or "Extra ₹20" for counted cash against expected cash. */
export function cashDifferenceLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  expectedPaise: number,
  countedPaise: number,
): string {
  const diff = countedPaise - expectedPaise;
  if (diff === 0) return t('close.matches');
  return diff < 0
    ? t('close.short', { amount: formatRupees(-diff) })
    : t('close.extra', { amount: formatRupees(diff) });
}

export default function CloseDay({ salon, date, onDone }: Props) {
  const { t } = useTranslation();
  const totals = useLiveQuery(() => dayTotals(date), [date]);
  const [counted, setCounted] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const countedPaise = parseRupees(counted);

  async function confirm() {
    if (busy) return;
    if (countedPaise === null) return setError(t('close.errCounted'));
    setBusy(true);
    await closeDay({ salon, businessDate: date, countedCashPaise: countedPaise, note });
    onDone();
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onDone}>
          ‹ {t('common.back')}
        </button>
        <h1 className="text-xl font-bold">{t('owner.closeDay')}</h1>
      </header>

      <main className="flex-1 space-y-5">
        <dl className="grid grid-cols-2 gap-3">
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <dt className="text-stone-600">{t('close.expected')}</dt>
            <dd className="text-3xl font-bold" data-testid="close-expected">
              {totals ? formatRupees(totals.cashPaise) : ''}
            </dd>
          </div>
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <dt className="text-stone-600">{t('close.upi')}</dt>
            <dd className="text-3xl font-bold">{totals ? formatRupees(totals.upiPaise) : ''}</dd>
          </div>
        </dl>

        <label className="block">
          <span className="mb-1 block font-semibold">{t('close.counted')}</span>
          <span className="mb-2 block text-stone-600">{t('close.hint')}</span>
          <input
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-3xl font-bold"
            inputMode="decimal"
            value={counted}
            onChange={(e) => {
              setCounted(e.target.value);
              setError(null);
            }}
            autoFocus
          />
        </label>

        {totals && countedPaise !== null && (
          <p
            data-testid="close-difference"
            className={`rounded-xl px-4 py-3 text-lg font-semibold ${
              countedPaise === totals.cashPaise ? 'bg-emerald-100 text-emerald-900' : 'bg-amber-100 text-amber-900'
            }`}
          >
            {cashDifferenceLabel(t, totals.cashPaise, countedPaise)}
          </p>
        )}

        <label className="block">
          <span className="mb-2 block font-semibold">{t('close.note')}</span>
          <input
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg"
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
        </label>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800">
            {error}
          </p>
        )}
      </main>

      <button
        type="button"
        disabled={busy || !totals}
        className="mt-6 w-full rounded-xl bg-teal-700 py-4 text-lg font-semibold text-white disabled:opacity-60"
        onClick={() => void confirm()}
      >
        {t('owner.closeDay')}
      </button>
    </div>
  );
}
