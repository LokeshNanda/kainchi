import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type PaymentMode, type Salon } from '../db';
import { localName } from '../i18n';
import { cancelBill, correctBill } from '../lib/bills';
import { formatRupees, parseRupees } from '../lib/money';

interface Props {
  salon: Salon;
  bill: Bill;
  onDone: () => void;
}

const chip = (on: boolean) =>
  `rounded-xl border-2 px-4 py-3 text-left font-semibold ${
    on ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white'
  }`;

export default function CorrectEntry({ salon, bill, onDone }: Props) {
  const { t } = useTranslation();
  const originalServiceIds = bill.items.map((i) => i.serviceId);

  // Current staff and services, plus any no longer active that this bill used.
  const staff = useLiveQuery(
    async () =>
      (await db.staff.where('salonId').equals(salon.id).sortBy('sortOrder')).filter(
        (s) => s.active || s.id === bill.staffId,
      ),
    [salon.id, bill.staffId],
  );
  const services = useLiveQuery(
    async () =>
      (await db.services.where('salonId').equals(salon.id).sortBy('sortOrder')).filter(
        (s) => s.active || originalServiceIds.includes(s.id),
      ),
    [salon.id, bill.id],
  );

  const [staffId, setStaffId] = useState(bill.staffId);
  const [selected, setSelected] = useState<string[]>(originalServiceIds);
  const [amount, setAmount] = useState(String(bill.totalPaise / 100));
  const [paymentMode, setPaymentMode] = useState<PaymentMode>(bill.paymentMode);
  const [cancelling, setCancelling] = useState(false);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function toggle(id: string) {
    const next = selected.includes(id) ? selected.filter((x) => x !== id) : [...selected, id];
    setSelected(next);
    // The amount follows the listed prices of the new selection.
    const listed = (services ?? []).filter((s) => next.includes(s.id)).reduce((sum, s) => sum + s.pricePaise, 0);
    setAmount(String(listed / 100));
  }

  async function save() {
    const chosenStaff = staff?.find((s) => s.id === staffId);
    const chosen = (services ?? []).filter((s) => selected.includes(s.id));
    const totalPaise = parseRupees(amount);
    if (!chosenStaff || busy) return;
    if (chosen.length === 0) return setError(t('correct.errServices'));
    if (totalPaise === null) return setError(t('correct.errAmount'));
    setBusy(true);
    await correctBill({ original: bill, staff: chosenStaff, services: chosen, paymentMode, totalPaise });
    onDone();
  }

  async function confirmCancel() {
    if (busy) return;
    if (!reason.trim()) return setError(t('correct.errReason'));
    setBusy(true);
    await cancelBill(bill.id, reason);
    onDone();
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onDone}>
          ‹ {t('common.back')}
        </button>
        <h1 className="text-xl font-bold">{t('correct.title')}</h1>
      </header>

      <main className="flex-1 space-y-5">
        <section>
          <h2 className="mb-2 font-semibold text-stone-600">{t('correct.staff')}</h2>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('correct.staff')}>
            {staff?.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={staffId === s.id}
                className={chip(staffId === s.id)}
                onClick={() => setStaffId(s.id)}
              >
                {s.name}
              </button>
            ))}
          </div>
        </section>

        <section>
          <h2 className="mb-2 font-semibold text-stone-600">{t('correct.services')}</h2>
          <div className="grid grid-cols-2 gap-2">
            {services?.map((s) => {
              const on = selected.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  aria-label={`${localName(s)} ${formatRupees(s.pricePaise)}`}
                  className={chip(on)}
                  onClick={() => toggle(s.id)}
                >
                  <span className="block leading-tight">{localName(s)}</span>
                  <span className={`block text-sm ${on ? 'text-teal-100' : 'text-stone-500'}`}>
                    {formatRupees(s.pricePaise)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <label className="block">
          <span className="mb-2 block font-semibold text-stone-600">{t('entry.amount')}</span>
          <input
            className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-2xl font-bold"
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </label>

        <section>
          <h2 className="mb-2 font-semibold text-stone-600">{t('correct.payment')}</h2>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('correct.payment')}>
            {(['cash', 'upi'] as const).map((mode) => (
              <button
                key={mode}
                type="button"
                role="radio"
                aria-checked={paymentMode === mode}
                className={`${chip(paymentMode === mode)} text-center text-lg`}
                onClick={() => setPaymentMode(mode)}
              >
                {mode === 'cash' ? t('common.cash') : t('common.upi')}
              </button>
            ))}
          </div>
        </section>

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800">
            {error}
          </p>
        )}

        <button
          type="button"
          disabled={busy}
          className="w-full rounded-xl bg-teal-700 py-4 text-lg font-semibold text-white disabled:opacity-60"
          onClick={() => void save()}
        >
          {t('correct.save')}
        </button>
      </main>

      <footer className="mt-8 border-t border-stone-200 pt-4">
        {cancelling ? (
          <div className="space-y-3">
            <label className="block">
              <span className="mb-2 block font-semibold text-stone-600">{t('correct.reason')}</span>
              <input
                className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg"
                value={reason}
                onChange={(e) => setReason(e.target.value)}
                autoFocus
              />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className="rounded-xl border-2 border-stone-300 bg-white py-3 font-semibold"
                onClick={() => {
                  setCancelling(false);
                  setError(null);
                }}
              >
                {t('correct.keep')}
              </button>
              <button
                type="button"
                disabled={busy}
                className="rounded-xl bg-red-700 py-3 font-semibold text-white disabled:opacity-60"
                onClick={() => void confirmCancel()}
              >
                {t('correct.confirmCancel')}
              </button>
            </div>
          </div>
        ) : (
          <button type="button" className="py-2 font-semibold text-red-700" onClick={() => setCancelling(true)}>
            {t('correct.cancelEntry')}
          </button>
        )}
      </footer>
    </div>
  );
}
