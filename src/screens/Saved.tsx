import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import type { Bill } from '../db';
import { undoBill } from '../lib/bills';
import { formatRupees } from '../lib/money';

/** How long the confirmation stays up before returning to the staff tiles. */
const SHOW_MS = 2000;

interface Props {
  bill: Bill;
  onDone: () => void;
  onUndone: () => void;
}

export default function Saved({ bill, onDone, onUndone }: Props) {
  const { t } = useTranslation();
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    timer.current = setTimeout(onDone, SHOW_MS);
    return () => clearTimeout(timer.current);
    // The timer runs once for this bill. onDone is a fresh closure on each render.
  }, [bill.id]);

  async function undo() {
    clearTimeout(timer.current);
    await undoBill(bill.id, bill.staffId);
    onUndone();
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-6 bg-emerald-700 p-6 text-white">
      <span aria-hidden="true" className="flex h-28 w-28 items-center justify-center rounded-full bg-white text-7xl text-emerald-700">
        ✓
      </span>
      <h1 className="text-4xl font-bold">{t('saved.title')}</h1>
      <p className="text-3xl font-semibold">
        {formatRupees(bill.totalPaise)} · {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
      </p>
      <button
        type="button"
        className="mt-4 rounded-2xl border-2 border-white px-10 py-4 text-xl font-semibold"
        onClick={() => void undo()}
      >
        {t('common.undo')}
      </button>
    </div>
  );
}
