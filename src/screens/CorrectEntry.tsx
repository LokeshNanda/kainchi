import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Banknote, QrCode, Trash2 } from 'lucide-react';
import { db, type Bill, type PaymentMode, type Salon } from '../db';
import { localName } from '../i18n';
import { cancelBill, correctBill } from '../lib/bills';
import { formatRupees, parseRupees } from '../lib/money';
import { Avatar, ErrorNote, Field, Screen, SectionTitle, TopBar, btnDanger, btnPrimary, btnQuiet, chip, inputClass } from '../ui';

interface Props {
  salon: Salon;
  bill: Bill;
  onDone: () => void;
}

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
    <Screen>
      <TopBar title={t('correct.title')} backLabel={t('common.back')} onBack={onDone} />

      <main className="flex-1 space-y-6">
        <section>
          <SectionTitle>{t('correct.staff')}</SectionTitle>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('correct.staff')}>
            {staff?.map((s) => (
              <button
                key={s.id}
                type="button"
                role="radio"
                aria-checked={staffId === s.id}
                className={`${chip(staffId === s.id)} flex items-center gap-2 py-2 pl-2`}
                onClick={() => setStaffId(s.id)}
              >
                <Avatar name={s.name} className="h-8 w-8 text-sm" />
                {s.name}
              </button>
            ))}
          </div>
        </section>

        <section>
          <SectionTitle>{t('correct.services')}</SectionTitle>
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
                  <span className={`block text-sm tabular-nums ${on ? 'text-brass-bright' : 'text-muted'}`}>
                    {formatRupees(s.pricePaise)}
                  </span>
                </button>
              );
            })}
          </div>
        </section>

        <Field label={t('entry.amount')}>
          <input
            className={`${inputClass} text-3xl font-semibold tracking-tight tabular-nums`}
            inputMode="decimal"
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
          />
        </Field>

        <section>
          <SectionTitle>{t('correct.payment')}</SectionTitle>
          <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('correct.payment')}>
            {(['cash', 'upi'] as const).map((mode) => {
              const Icon = mode === 'cash' ? Banknote : QrCode;
              return (
                <button
                  key={mode}
                  type="button"
                  role="radio"
                  aria-checked={paymentMode === mode}
                  className={`${chip(paymentMode === mode)} flex min-h-14 items-center justify-center gap-2 text-lg`}
                  onClick={() => setPaymentMode(mode)}
                >
                  <Icon aria-hidden="true" className="h-5 w-5" />
                  {mode === 'cash' ? t('common.cash') : t('common.upi')}
                </button>
              );
            })}
          </div>
        </section>

        {!cancelling && <ErrorNote text={error} />}

        <button type="button" disabled={busy} className={btnPrimary} onClick={() => void save()}>
          {t('correct.save')}
        </button>
      </main>

      <footer className="mt-8 border-t border-line pt-4">
        {cancelling ? (
          <div className="space-y-3">
            <Field label={t('correct.reason')}>
              <input className={inputClass} value={reason} onChange={(e) => setReason(e.target.value)} autoFocus />
            </Field>
            <ErrorNote text={error} />
            <div className="grid grid-cols-2 gap-2">
              <button
                type="button"
                className={btnQuiet}
                onClick={() => {
                  setCancelling(false);
                  setError(null);
                }}
              >
                {t('correct.keep')}
              </button>
              <button type="button" disabled={busy} className={btnDanger} onClick={() => void confirmCancel()}>
                {t('correct.confirmCancel')}
              </button>
            </div>
          </div>
        ) : (
          <button
            type="button"
            className="flex min-h-11 items-center gap-2 px-1 font-semibold text-danger"
            onClick={() => setCancelling(true)}
          >
            <Trash2 aria-hidden="true" className="h-4 w-4" />
            {t('correct.cancelEntry')}
          </button>
        )}
      </footer>
    </Screen>
  );
}
