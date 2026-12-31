import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Banknote, Check, Coffee, Footprints, ListChecks, Pencil, Phone, QrCode, X } from 'lucide-react';
import { db, type Bill, type PaymentMode, type Salon, type Staff } from '../db';
import { localName } from '../i18n';
import { createBill } from '../lib/bills';
import { businessDate } from '../lib/businessDate';
import { isDayClosed } from '../lib/dayClose';
import { formatRupees, parseRupees } from '../lib/money';
import {
  finishServing,
  inLine,
  isAway,
  learnServiceTimes,
  markNotHere,
  queueFor,
  setAway,
  startServing,
  startWalkIn,
} from '../lib/queue';
import { Avatar, BackButton, Notice, inputClass } from '../ui';

interface Props {
  salon: Salon;
  staff: Staff;
  onSaved: (bill: Bill) => void;
  /** Omitted when the owner is entering on a staff member's behalf. */
  onMyDay?: () => void;
  onExit: () => void;
}

const payButton =
  'flex min-h-16 items-center justify-center gap-2.5 rounded-2xl text-xl font-semibold text-white transition duration-150 active:scale-[0.98] disabled:opacity-40 disabled:active:scale-100';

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

  // The queue customer this bill is for: whoever this staff member is serving.
  const queue = useLiveQuery(() => queueFor(today), [today]);
  const [unlinked, setUnlinked] = useState(false);
  const serving = queue?.find((e) => e.status === 'serving' && e.staffId === staff.id);
  const linked = serving && !unlinked ? serving : undefined;
  // If they are serving no one, the next customer who would accept them can be taken here.
  const nextUp = serving
    ? undefined
    : queue?.find((e) => inLine(e) && (e.preferredStaffId === null || e.preferredStaffId === staff.id));

  // Read live: the staff prop is a copy from when they signed in.
  const away = useLiveQuery(async () => isAway((await db.staff.get(staff.id)) ?? staff, today), [staff.id, today]) ?? false;

  // A customer who said what they want arrives with those services already ticked.
  const servingId = serving?.id;
  useEffect(() => {
    const wanted = serving?.serviceIds ?? [];
    if (wanted.length > 0) setSelected((list) => (list.length === 0 ? wanted : list));
    // Only when a different customer sits down, not on every queue change.
  }, [servingId]);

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
        customerPhone: phone ?? linked?.phone,
      });
      if (linked) {
        await finishServing(linked.id, bill.id);
        // Each timed visit sharpens how long the app thinks a service takes.
        void learnServiceTimes(salon.id).catch(() => undefined);
      }
      onSaved(bill);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto flex h-full max-w-md animate-rise flex-col">
      <header className="flex items-center gap-3 px-5 pb-3 pt-[max(1rem,env(safe-area-inset-top))]">
        <BackButton label={t('entry.exit')} onClick={onExit} />
        <div className="flex min-w-0 flex-1 items-center gap-2.5">
          <Avatar name={staff.name} className="h-9 w-9 text-base" />
          <p className="truncate text-lg font-semibold tracking-tight">{staff.name}</p>
        </div>
        {onMyDay && (
          <button
            type="button"
            className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold shadow-card ring-1 ring-ink/5 transition active:bg-canvas"
            onClick={onMyDay}
          >
            <ListChecks aria-hidden="true" className="h-4 w-4 text-brand" />
            {t('entry.myDay')}
          </button>
        )}
      </header>

      <main className="flex-1 overflow-y-auto px-5 pb-5">
        {linked && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl bg-brass-soft py-2 pl-4 pr-2">
            <p className="min-w-0 flex-1 truncate text-sm">
              <span className="text-brass">{t('queue.serving')}</span>{' '}
              <span className="font-semibold">
                #{linked.token} {linked.name}
              </span>
            </p>
            <button
              type="button"
              aria-label={t('queue.unlink', { name: linked.name })}
              className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-brass transition active:bg-brass/15"
              onClick={() => setUnlinked(true)}
            >
              <X aria-hidden="true" className="h-5 w-5" />
            </button>
          </div>
        )}
        {nextUp && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl bg-surface py-2 pl-4 pr-2 ring-1 ring-line">
            <p className="min-w-0 flex-1 truncate text-sm">
              <span className="text-muted">{t('queue.nextUp')}</span>{' '}
              <span className="font-semibold">
                #{nextUp.token} {nextUp.name}
              </span>
            </p>
            {/* Called and not in the shop: pass them over and offer the next customer. */}
            <button
              type="button"
              aria-label={t('queue.notHereLabel', { name: nextUp.name })}
              className="flex min-h-11 shrink-0 items-center rounded-full bg-ink/6 px-3.5 text-sm font-semibold transition active:bg-ink/10"
              onClick={() => void markNotHere(nextUp.id)}
            >
              {t('queue.notHere')}
            </button>
            <button
              type="button"
              className="flex min-h-11 shrink-0 items-center rounded-full bg-brand px-4 text-sm font-semibold text-white transition active:bg-brand-deep"
              onClick={() => void startServing(nextUp.id, staff.id)}
            >
              {t('queue.take')}
            </button>
          </div>
        )}
        {queue && !serving && away && (
          <div className="mb-3 flex items-center gap-3 rounded-2xl bg-warn-soft py-2 pl-4 pr-2 text-warn">
            <p className="min-w-0 flex-1 text-sm font-semibold">{t('queue.awayBanner')}</p>
            <button
              type="button"
              className="flex min-h-11 shrink-0 items-center rounded-full bg-brand px-4 text-sm font-semibold text-white transition active:bg-brand-deep"
              onClick={() => void setAway(staff.id, null)}
            >
              {t('queue.imBack')}
            </button>
          </div>
        )}
        {queue && !serving && !away && (
          <div className="mb-3 flex gap-2">
            {/* A customer who never joined the queue still fills this chair. */}
            <button
              type="button"
              className="flex min-h-11 flex-1 items-center justify-center gap-2 rounded-full bg-brand-soft px-4 text-sm font-semibold text-brand transition active:scale-[0.98]"
              onClick={() => void startWalkIn({ salon, staffId: staff.id, name: t('queue.walkIn') })}
            >
              <Footprints aria-hidden="true" className="h-4 w-4" />
              {t('queue.startWalkIn')}
            </button>
            <button
              type="button"
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-ink/6 px-4 text-sm font-semibold transition active:scale-[0.98]"
              onClick={() => void setAway(staff.id, today)}
            >
              <Coffee aria-hidden="true" className="h-4 w-4" />
              {t('queue.away')}
            </button>
          </div>
        )}
        <p className="mb-3 px-1 text-muted">{t('entry.pick')}</p>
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
                className={`relative flex min-h-26 flex-col justify-between rounded-3xl p-4 text-left transition duration-150 active:scale-[0.97] ${
                  on
                    ? 'bg-linear-to-br from-brand to-brand-deep text-white shadow-lift'
                    : 'bg-surface shadow-card ring-1 ring-ink/5'
                }`}
              >
                <span
                  aria-hidden="true"
                  className={`absolute right-3 top-3 flex h-6 w-6 items-center justify-center rounded-full transition duration-150 ${
                    on ? 'bg-brass-bright text-brand-deep' : 'ring-1 ring-line'
                  }`}
                >
                  {on && <Check className="h-4 w-4" strokeWidth={3} />}
                </span>
                <span className="pr-7 text-base font-semibold leading-tight">{localName(s)}</span>
                <span className={`text-xl font-semibold tabular-nums ${on ? 'text-brass-bright' : 'text-brand'}`}>
                  {formatRupees(s.pricePaise)}
                </span>
              </button>
            );
          })}
        </div>

        <div className="mt-4">
          {phone === null ? (
            <button
              type="button"
              className="flex min-h-11 items-center gap-2 px-1 font-semibold text-brand"
              onClick={() => setPhone('')}
            >
              <Phone aria-hidden="true" className="h-4 w-4" />
              {t('entry.addPhone')}
            </button>
          ) : (
            <input
              className={inputClass}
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

      <footer className="space-y-3 rounded-t-[28px] bg-surface px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 shadow-dock">
        {dayClosed && (
          <Notice tone="warn" role="alert">
            {t('entry.dayClosed')}
          </Notice>
        )}
        <div className="flex min-h-12 items-center justify-between gap-3">
          <span className="text-muted">{t('entry.total')}</span>
          {overrideText === null ? (
            <span className="flex items-center gap-3">
              {salon.allowPriceOverride && chosen.length > 0 && (
                <button
                  type="button"
                  className="flex min-h-11 items-center gap-1.5 rounded-full bg-brand-soft px-3.5 text-sm font-semibold text-brand"
                  onClick={() => setOverrideText(String(listedTotal / 100))}
                >
                  <Pencil aria-hidden="true" className="h-3.5 w-3.5" />
                  {t('entry.changeAmount')}
                </button>
              )}
              <span
                className={`text-4xl font-semibold tracking-tight tabular-nums ${chosen.length === 0 ? 'text-faint' : ''}`}
                data-testid="total"
              >
                {formatRupees(total)}
              </span>
            </span>
          ) : (
            <input
              className={`w-36 rounded-2xl bg-surface px-3 py-2 text-right text-2xl font-semibold tabular-nums outline-none ring-2 ${
                overrideInvalid ? 'ring-danger' : 'ring-brand'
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
          <button type="button" disabled={!canPay} onClick={() => void pay('cash')} className={`${payButton} bg-cash`}>
            <Banknote aria-hidden="true" className="h-6 w-6" />
            {t('common.cash')}
          </button>
          <button type="button" disabled={!canPay} onClick={() => void pay('upi')} className={`${payButton} bg-upi`}>
            <QrCode aria-hidden="true" className="h-6 w-6" />
            {t('common.upi')}
          </button>
        </div>
      </footer>
    </div>
  );
}
