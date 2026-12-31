import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Banknote, Check, QrCode, Undo2 } from 'lucide-react';
import type { Bill } from '../db';
import { undoBill } from '../lib/bills';
import { formatRupees } from '../lib/money';

/** How long the confirmation stays up before returning to the staff tiles. Matches animate-drain. */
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

  const ModeGlyph = bill.paymentMode === 'cash' ? Banknote : QrCode;

  return (
    <div className="relative mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-5 overflow-hidden bg-linear-to-b from-brand to-brand-deep p-6 text-white">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -top-24 h-80 w-80 rounded-full bg-brass-bright/20 blur-3xl"
      />
      <span
        aria-hidden="true"
        className="relative flex h-28 w-28 animate-pop items-center justify-center rounded-full bg-white text-brand shadow-lift ring-8 ring-white/15"
      >
        <Check className="h-14 w-14" strokeWidth={3} />
      </span>
      <h1 className="relative text-3xl font-semibold tracking-tight">{t('saved.title')}</h1>
      <p className="relative flex animate-rise items-center gap-3 text-5xl font-semibold tracking-tight tabular-nums">
        {formatRupees(bill.totalPaise)}
      </p>
      <p className="relative flex items-center gap-2 rounded-full bg-white/12 px-4 py-2 font-medium ring-1 ring-white/15">
        <ModeGlyph aria-hidden="true" className="h-5 w-5 text-brass-bright" />
        {bill.paymentMode === 'cash' ? t('common.cash') : t('common.upi')}
      </p>
      <button
        type="button"
        className="relative mt-6 flex min-h-14 items-center gap-2 rounded-2xl bg-white/10 px-10 text-lg font-semibold ring-1 ring-white/40 transition active:bg-white/20"
        onClick={() => void undo()}
      >
        <Undo2 aria-hidden="true" className="h-5 w-5" />
        {t('common.undo')}
      </button>
      <span aria-hidden="true" className="absolute inset-x-0 bottom-0 h-1.5 bg-white/10">
        <span className="block h-full origin-left animate-drain bg-brass-bright" />
      </span>
    </div>
  );
}
