import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type PaymentMode, type Salon, type Staff } from '../db';
import { localName } from '../i18n';
import { createBill } from '../lib/bills';
import { businessDate } from '../lib/businessDate';
import { isDayClosed } from '../lib/dayClose';
import { formatRupees, parseRupees } from '../lib/money';

interface Props {
  salon: Salon;
  staff: Staff;
  onSaved: (bill: Bill) => void;
  /** Omitted when the owner is entering on a staff member's behalf. */
  onMyDay?: () => void;
  onExit: () => void;
}

export default function NewEntry({ salon, staff, onSaved, onMyDay, onExit }: Props) {
  const { t } = useTranslation();
  const services = useLiveQuery(
    async () => (await db.services.where('salonId').equals(salon.id).sortBy('sortOrder')).filter((s) => s.active),
    [salon.id],
  );
  const [selected, setSelected] = useState<string[]>([]);
  const [overrideText, setOverrideText] = useState<string | null>(null);
  const [phone, setPhone] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const chosen = (services ?? []).filter((s) => selected.includes(s.id));
  const listedTotal = chosen.reduce((sum, s) => sum + s.pricePaise, 0);
  const overridePaise = overrideText === null ? null : parseRupees(overrideText);
  const overrideInvalid = overrideText !== null && overridePaise === null;
  const total = overridePaise ?? listedTotal;
  const today = businessDate(new Date(), salon.dayCutoffTime);
  const dayClosed = useLiveQuery(() => isDayClosed(today), [today]) ?? false;
  const canPay = chosen.length > 0 && !overrideInvalid && !saving && !dayClosed;

  function toggle(id: string) {
    setSelected((list) => (list.includes(id) ? list.filter((x) => x !== id) : [...list, id]));
    // A changed selection makes any typed amount stale.
    setOverrideText(null);
  }

  async function pay(paymentMode: PaymentMode) {
    if (!canPay) return;
    setSaving(true);
    try {
      const bill = await createBill({
        salon,
        staff,
        services: chosen,
        paymentMode,
        overrideTotalPaise: overridePaise,
        customerPhone: phone,
      });
      onSaved(bill);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-md flex-col">
      <header className="flex items-center justify-between gap-3 p-4">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onExit}>
          ‹ {t('entry.exit')}
        </button>
        <p className="truncate text-lg font-bold">{staff.name}</p>
{onMyDay ? (
          <button
            type="button"
            className="rounded-full border border-stone-300 bg-white px-4 py-2 font-semibold"
            onClick={onMyDay}
          >
            {t('entry.myDay')}
          </button>
        ) : (
          <span className="w-16" />
        )}
      </header>

      <main className="flex-1 overflow-y-auto px-4 pb-4">
        <p className="mb-3 text-stone-600">{t('entry.pick')}</p>
        <div className="grid grid-cols-2 gap-3">
          {services?.map((s) => {
            const on = selected.includes(s.id);
            return (
              <button
                key={s.id}
                type="button"
                aria-pressed={on}
                aria-label={`${localName(s)} ${formatRupees(s.pricePaise)}`}
                onClick={() => toggle(s.id)}
                className={`flex min-h-24 flex-col justify-between rounded-2xl border-2 p-3 text-left active:scale-95 ${
                  on ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-200 bg-white'
                }`}
              >
                <span className="text-lg font-semibold leading-tight">{localName(s)}</span>
                <span className={`text-xl font-bold ${on ? 'text-white' : 'text-teal-800'}`}>
                  {formatRupees(s.pricePaise)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          {phone === null ? (
            <button type="button" className="py-2 font-semibold text-teal-800" onClick={() => setPhone('')}>
              + {t('entry.addPhone')}
            </button>
          ) : (
            <input
              className="w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg"
              type="tel"
              inputMode="tel"
              maxLength={13}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              placeholder={t('entry.phone')}
              aria-label={t('entry.phone')}
              autoFocus
            />
          )}
        </div>
      </main>

      <footer className="space-y-3 border-t border-stone-200 bg-white p-4">
        {dayClosed && (
          <p role="alert" className="rounded-xl bg-amber-100 px-4 py-3 font-semibold text-amber-900">
            {t('entry.dayClosed')}
          </p>
        )}
        <div className="flex items-center justify-between gap-3">
          <span className="text-lg text-stone-600">{t('entry.total')}</span>
          {overrideText === null ? (
            <span className="flex items-center gap-3">
              {salon.allowPriceOverride && chosen.length > 0 && (
                <button
                  type="button"
                  className="font-semibold text-teal-800 underline"
                  onClick={() => setOverrideText(String(listedTotal / 100))}
                >
                  {t('entry.changeAmount')}
                </button>
              )}
              <span className="text-3xl font-bold" data-testid="total">
                {formatRupees(total)}
              </span>
            </span>
          ) : (
            <input
              className={`w-36 rounded-xl border-2 px-3 py-2 text-right text-2xl font-bold ${
                overrideInvalid ? 'border-red-600' : 'border-teal-700'
              }`}
              inputMode="decimal"
              value={overrideText}
              onChange={(e) => setOverrideText(e.target.value)}
              aria-label={t('entry.amount')}
              aria-invalid={overrideInvalid}
              autoFocus
            />
          )}
        </div>
        <div className="grid grid-cols-2 gap-3">
          <button
            type="button"
            disabled={!canPay}
            onClick={() => void pay('cash')}
            className="rounded-2xl bg-emerald-700 py-5 text-2xl font-bold text-white disabled:opacity-40"
          >
            {t('common.cash')}
          </button>
          <button
            type="button"
            disabled={!canPay}
            onClick={() => void pay('upi')}
            className="rounded-2xl bg-indigo-700 py-5 text-2xl font-bold text-white disabled:opacity-40"
          >
            {t('common.upi')}
          </button>
        </div>
      </footer>
    </div>
  );
}
