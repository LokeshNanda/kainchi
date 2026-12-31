import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Banknote, Lock, QrCode } from 'lucide-react';
import type { Salon } from '../db';
import { closeDay, dayTotals } from '../lib/dayClose';
import { formatRupees, parseRupees } from '../lib/money';
import { ErrorNote, Field, Notice, Screen, TopBar, btnPrimary, card, inputClass } from '../ui';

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
    <Screen>
      <TopBar title={t('owner.closeDay')} backLabel={t('common.back')} onBack={onDone} />

      <main className="flex-1 space-y-5">
        <dl className="grid grid-cols-2 gap-3">
          <div className={`${card} p-4`}>
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <Banknote aria-hidden="true" className="h-4 w-4 text-cash" />
              {t('close.expected')}
            </dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums" data-testid="close-expected">
              {totals ? formatRupees(totals.cashPaise) : ''}
            </dd>
          </div>
          <div className={`${card} p-4`}>
            <dt className="flex items-center gap-1.5 text-sm text-muted">
              <QrCode aria-hidden="true" className="h-4 w-4 text-upi" />
              {t('close.upi')}
            </dt>
            <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums">
              {totals ? formatRupees(totals.upiPaise) : ''}
            </dd>
          </div>
        </dl>

        <label className="block">
          <span className="mb-0.5 block px-1 text-sm font-semibold">{t('close.counted')}</span>
          <span className="mb-2 block px-1 text-sm text-muted">{t('close.hint')}</span>
          <input
            className={`${inputClass} py-4 text-4xl font-semibold tracking-tight tabular-nums`}
            inputMode="decimal"
            placeholder="0"
            value={counted}
            onChange={(e) => {
              setCounted(e.target.value);
              setError(null);
            }}
            autoFocus
          />
        </label>

        {totals && countedPaise !== null && (
          <Notice tone={countedPaise === totals.cashPaise ? 'ok' : 'warn'} testId="close-difference">
            {cashDifferenceLabel(t, totals.cashPaise, countedPaise)}
          </Notice>
        )}

        <Field label={t('close.note')}>
          <input className={inputClass} value={note} onChange={(e) => setNote(e.target.value)} />
        </Field>

        <ErrorNote text={error} />
      </main>

      <button type="button" disabled={busy || !totals} className={`${btnPrimary} mt-6`} onClick={() => void confirm()}>
        <Lock aria-hidden="true" className="h-5 w-5 text-brass-bright" />
        {t('owner.closeDay')}
      </button>
    </Screen>
  );
}
