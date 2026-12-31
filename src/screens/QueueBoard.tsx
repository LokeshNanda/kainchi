import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, UserPlus } from 'lucide-react';
import type { QueueEntry, Salon } from '../db';
import { joinQueue, roundWait } from '../lib/queue';
import { customerLink } from '../lib/sync';
import { Avatar, BrandMark, Screen, TopBar } from '../ui';
import { waitLabel } from './Queue';
import QrCode from './QrCode';
import QueueJoin from './QueueJoin';
import { useQueue } from './useQueue';

/** How long a customer's token stays on screen before the board returns. */
const TICKET_MS = 8000;

interface Props {
  salon: Salon;
  onBack: () => void;
}

/**
 * The screen turned toward customers: who is being served, who is waiting and
 * for how long, and a way to add themselves. Shows names and tokens only.
 */
export default function QueueBoard({ salon, onBack }: Props) {
  const { t } = useTranslation();
  const queue = useQueue(salon);
  const [joining, setJoining] = useState(false);
  const [ticket, setTicket] = useState<QueueEntry | null>(null);

  useEffect(() => {
    if (!ticket) return;
    const id = setTimeout(() => setTicket(null), TICKET_MS);
    return () => clearTimeout(id);
  }, [ticket]);

  const staffName = (id: string | null) => queue.staff.find((s) => s.id === id)?.name ?? '';

  if (joining) {
    return (
      <Screen>
        <TopBar title={t('queue.joinSelf')} backLabel={t('common.back')} onBack={() => setJoining(false)} />
        <QueueJoin
          staff={queue.staff}
          services={queue.pickable(salon.showPricesOnLink ?? false)}
          submitLabel={t('queue.joinSelf')}
          onSubmit={async (values) => {
            const entry = await joinQueue({ salon, ...values });
            setJoining(false);
            setTicket(entry);
          }}
        />
      </Screen>
    );
  }

  if (ticket) {
    const wait = queue.waits.get(ticket.id) ?? 0;
    return (
      <div className="relative mx-auto flex min-h-full max-w-md flex-col items-center justify-center gap-5 overflow-hidden bg-linear-to-b from-brand to-brand-deep p-6 text-center text-white">
        <span
          aria-hidden="true"
          className="pointer-events-none absolute -top-24 h-80 w-80 rounded-full bg-brass-bright/20 blur-3xl"
        />
        <p className="relative text-lg font-medium text-white/75">{t('queue.yourNumber')}</p>
        <p
          className="relative flex h-40 w-40 animate-pop items-center justify-center rounded-[2.5rem] bg-white text-7xl font-semibold tabular-nums text-brand shadow-lift ring-8 ring-white/15"
          data-testid="ticket-token"
        >
          {ticket.token}
        </p>
        <p className="relative text-2xl font-semibold tracking-tight">{ticket.name}</p>
        <p className="relative max-w-64 text-white/85">
          {wait <= 0 ? t('queue.ticketNext') : t('queue.ticketWait', { count: roundWait(wait) })}
        </p>
        <button
          type="button"
          className="relative mt-4 min-h-14 rounded-2xl bg-white/10 px-12 text-lg font-semibold ring-1 ring-white/40 transition active:bg-white/20"
          onClick={() => setTicket(null)}
        >
          {t('queue.done')}
        </button>
      </div>
    );
  }

  return (
    <div className="mx-auto flex min-h-full max-w-md animate-rise flex-col bg-linear-to-b from-brand to-brand-deep px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-white">
      <header className="mb-6 flex items-center gap-3">
        <button
          type="button"
          aria-label={t('common.back')}
          onClick={onBack}
          className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-white/10 ring-1 ring-white/15 transition active:bg-white/20"
        >
          <ChevronLeft aria-hidden="true" className="h-6 w-6" />
        </button>
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold leading-tight tracking-tight">{salon.name}</p>
          <p className="flex items-center gap-2 text-sm text-white/75">
            <span aria-hidden="true" className="h-2 w-2 animate-pulse rounded-full bg-brass-bright" />
            {t('queue.live')}
          </p>
        </div>
        <BrandMark className="h-11 w-11 ring-1 ring-white/15" />
      </header>

      <section className="mb-6">
        <h2 className="mb-2.5 px-1 text-sm font-semibold uppercase tracking-wider text-white/70">
          {t('queue.nowServing')}
        </h2>
        {queue.serving.length === 0 ? (
          <p className="rounded-3xl bg-white/8 px-4 py-5 text-center text-white/70 ring-1 ring-white/10">-</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {queue.serving.map((e) => (
              <li key={e.id} className="rounded-3xl bg-white p-4 text-ink shadow-lift">
                <p className="text-5xl font-semibold tracking-tight tabular-nums text-brand">{e.token}</p>
                <p className="mt-1 truncate font-semibold">{e.name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-muted">
                  <Avatar name={staffName(e.staffId)} className="h-5 w-5 text-[10px] ring-0" />
                  <span className="truncate">{staffName(e.staffId)}</span>
                </p>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="flex-1">
        <h2 className="mb-2.5 flex items-baseline justify-between px-1 text-sm font-semibold uppercase tracking-wider text-white/70">
          {t('queue.waitingHeading')}
          <span className="normal-case tracking-normal">{t('queue.waiting', { count: queue.waiting.length })}</span>
        </h2>
        {queue.loaded && queue.waiting.length === 0 ? (
          <p className="rounded-3xl bg-white/8 px-4 py-8 text-center text-white/80 ring-1 ring-white/10">
            {t('queue.empty')}
          </p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-3xl bg-white/8 px-4 ring-1 ring-white/10">
            {queue.waiting.map((e) => (
              <li key={e.id} className="flex items-center gap-3 py-3">
                <span className="flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl bg-white/12 text-lg font-semibold tabular-nums text-brass-bright">
                  {e.token}
                </span>
                <span className="min-w-0 flex-1 truncate font-semibold">{e.name}</span>
                <span className="shrink-0 text-sm text-white/80">{waitLabel(t, queue.waits.get(e.id) ?? 0)}</span>
              </li>
            ))}
          </ul>
        )}
      </section>

      {salon.publicSlug && (
        <div className="mt-6 flex items-center gap-4 rounded-3xl bg-white/8 p-3 ring-1 ring-white/10">
          <QrCode value={customerLink(salon.publicSlug)} className="h-24 w-24 shrink-0 rounded-2xl bg-white p-1.5" />
          <p className="min-w-0 flex-1 text-sm text-white/85">{t('online.scanHint')}</p>
        </div>
      )}

      <button
        type="button"
        className="sticky bottom-4 mt-4 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brass-bright px-5 text-lg font-semibold text-brand-deep shadow-lift transition duration-150 active:scale-[0.98]"
        onClick={() => setJoining(true)}
      >
        <UserPlus aria-hidden="true" className="h-5 w-5" />
        {t('queue.joinSelf')}
      </button>
    </div>
  );
}
