import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Languages, RefreshCw, UserPlus } from 'lucide-react';
import type { QueueEntry } from '../db';
import { currentLang, localName, setLang } from '../i18n';
import { DEFAULT_SERVICE_MINUTES, estimateWaits, inLine, roundWait, serviceMinutes, visitMinutes } from '../lib/queue';
import { fetchPublicQueue, joinPublicQueue, leavePublicQueue, type PublicQueueData } from '../lib/sync';
import { supabase } from '../lib/supabase';
import { Avatar, BrandMark, Screen, TopBar } from '../ui';
import { placeLabel } from './Queue';
import QueueJoin from './QueueJoin';

const REFRESH_MS = 15_000;

/** The customer's own place in the queue, remembered on their phone for the day. */
interface Ticket {
  id: string;
  token: number;
  day: string;
  /** Lets this phone, and no other, take the customer off the queue. Missing on older tickets. */
  leaveCode?: string;
}

const ticketKey = (slug: string) => `kainchi.ticket.${slug}`;
const todayKey = () => new Date().toDateString();

function savedTicket(slug: string): Ticket | null {
  try {
    const ticket = JSON.parse(localStorage.getItem(ticketKey(slug)) ?? 'null') as Ticket | null;
    return ticket && ticket.day === todayKey() ? ticket : null;
  } catch {
    return null;
  }
}

/**
 * What a customer sees after scanning the salon's QR code: the live queue,
 * read from the server, and a way to join it. No sign-in, and nothing from
 * the salon's device is stored here.
 */
export default function PublicQueue({ slug }: { slug: string }) {
  const { t } = useTranslation();
  // undefined while loading, null when the link matches no salon.
  const [data, setData] = useState<PublicQueueData | null | undefined>(undefined);
  const [failed, setFailed] = useState(false);
  const [joining, setJoining] = useState(false);
  const [ticket, setTicket] = useState<Ticket | null>(() => savedTicket(slug));
  const [now, setNow] = useState(() => new Date());
  // Leaving takes two taps, so a stray touch does not lose a place in the queue.
  const [leaving, setLeaving] = useState<'idle' | 'confirm' | 'busy' | 'failed'>('idle');

  const load = useCallback(async () => {
    if (!supabase) return setData(null);
    try {
      setData(await fetchPublicQueue(slug));
      setFailed(false);
    } catch {
      setFailed(true);
    }
    setNow(new Date());
  }, [slug]);

  useEffect(() => {
    void load();
    const id = setInterval(() => {
      if (document.visibilityState === 'visible') void load();
    }, REFRESH_MS);
    const onVisible = () => document.visibilityState === 'visible' && void load();
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [load]);

  const lang = currentLang();
  const langButton = (
    <button
      type="button"
      className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-white/10 px-4 text-sm font-semibold ring-1 ring-white/15"
      onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
    >
      <Languages aria-hidden="true" className="h-4 w-4 text-brass-bright" />
      {lang === 'en' ? 'हिन्दी' : 'English'}
    </button>
  );
  const frame =
    'mx-auto flex min-h-full max-w-md animate-rise flex-col bg-linear-to-b from-brand to-brand-deep px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] text-white';

  if (!data) {
    const message = data === null ? t('publicQueue.notFound') : failed ? t('publicQueue.failed') : t('publicQueue.loading');
    return (
      <div className={`${frame} items-center justify-center gap-5 text-center`}>
        <BrandMark className="h-16 w-16 ring-1 ring-white/15" />
        <p className="max-w-64 text-lg text-white/85" role="status">
          {message}
        </p>
        {failed && (
          <button
            type="button"
            className="flex min-h-12 items-center gap-2 rounded-2xl bg-white/10 px-6 font-semibold ring-1 ring-white/40"
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden="true" className="h-4 w-4" />
            {t('publicQueue.retry')}
          </button>
        )}
      </div>
    );
  }

  // The server sends the same fields the device keeps, so the same estimate runs here.
  const entries = data.entries as unknown as QueueEntry[];
  const usual = serviceMinutes(entries, data.salon.avgServiceMinutes ?? DEFAULT_SERVICE_MINUTES);
  // The server says how long each customer's picked services take, not which services they are.
  const timing = new Map(data.entries.map((e) => [e.id, e]));
  const waits = estimateWaits(
    entries,
    data.staff.map((s) => s.id),
    now,
    (entry) => {
      const e = timing.get(entry.id);
      return e ? visitMinutes(e.serviceCount ?? 0, e.knownMinutes ?? 0, e.unmeasured ?? false, usual) : usual;
    },
  );
  // Customers who were called and were not there are shown last and hold up no one.
  const waiting = [...entries.filter(inLine), ...entries.filter((e) => e.status === 'waiting' && !!e.missedAt)];
  const serving = entries.filter((e) => e.status === 'serving');
  const staffName = (id: string | null) => data.staff.find((s) => s.id === id)?.name ?? '';
  const mine = ticket ? entries.find((e) => e.id === ticket.id) : undefined;
  // Once the customer is done or has left, the ticket has no more use.
  const active = mine && (mine.status === 'waiting' || mine.status === 'serving') ? mine : undefined;

  async function leave() {
    if (!ticket?.leaveCode) return;
    if (leaving !== 'confirm') return setLeaving('confirm');
    setLeaving('busy');
    try {
      await leavePublicQueue(slug, ticket.id, ticket.leaveCode);
      localStorage.removeItem(ticketKey(slug));
      setTicket(null);
      setLeaving('idle');
      await load();
    } catch {
      setLeaving('failed');
    }
  }

  if (joining) {
    return (
      <Screen>
        <TopBar title={t('queue.joinSelf')} backLabel={t('common.back')} onBack={() => setJoining(false)} />
        <QueueJoin
          staff={data.staff}
          services={(data.services ?? []).map((s) => ({ id: s.id, label: localName(s), pricePaise: s.pricePaise }))}
          submitLabel={t('queue.joinSelf')}
          onSubmit={async (values) => {
            let joined: { id: string; token: number };
            try {
              joined = await joinPublicQueue({ slug, ...values });
            } catch (err) {
              const full = err instanceof Error && err.message.includes('queue_full');
              throw new Error(full ? t('publicQueue.full') : t('publicQueue.joinFailed'));
            }
            const next = { ...joined, day: todayKey() };
            localStorage.setItem(ticketKey(slug), JSON.stringify(next));
            setTicket(next);
            setJoining(false);
            await load();
          }}
        />
      </Screen>
    );
  }

  return (
    <div className={frame}>
      <header className="mb-6 flex items-center gap-3">
        <BrandMark className="h-11 w-11 ring-1 ring-white/15" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold leading-tight tracking-tight">{data.salon.name}</p>
          <p className="flex items-center gap-2 text-sm text-white/75">
            <span aria-hidden="true" className={`h-2 w-2 rounded-full ${failed ? 'bg-white/40' : 'animate-pulse bg-brass-bright'}`} />
            {failed ? t('publicQueue.failed') : t('queue.live')}
          </p>
        </div>
        {langButton}
      </header>

      {active && ticket && (
        <section className="mb-6 rounded-3xl bg-white p-5 text-center text-ink shadow-lift" data-testid="my-ticket">
          <p className="text-sm font-medium text-muted">{t('queue.yourNumber')}</p>
          <p className="text-7xl font-semibold tracking-tight tabular-nums text-brand">{ticket.token}</p>
          <p className="mt-1 text-lg font-semibold">
            {active.status === 'serving'
              ? staffName(active.staffId)
                ? t('publicQueue.yourTurnWith', { name: staffName(active.staffId) })
                : t('publicQueue.yourTurn')
              : active.missedAt
                ? t('publicQueue.missed')
                : (waits.get(active.id) ?? 0) <= 0
                  ? t('queue.ticketNext')
                  : t('queue.ticketWait', { count: roundWait(waits.get(active.id) ?? 0) })}
          </p>
          <p className="mt-2 text-sm text-muted">{t('publicQueue.leaveNote')}</p>
          {active.status === 'waiting' && ticket.leaveCode && (
            <button
              type="button"
              disabled={leaving === 'busy'}
              className={`mt-3 min-h-11 rounded-full px-5 text-sm font-semibold transition disabled:opacity-50 ${
                leaving === 'confirm' ? 'bg-danger text-white' : 'bg-ink/6 text-ink'
              }`}
              onClick={() => void leave()}
            >
              {t(leaving === 'confirm' ? 'publicQueue.leaveConfirm' : 'publicQueue.leave')}
            </button>
          )}
          {leaving === 'failed' && (
            <p className="mt-2 text-sm font-semibold text-danger" role="alert">
              {t('publicQueue.leaveFailed')}
            </p>
          )}
        </section>
      )}

      <section className="mb-6">
        <h2 className="mb-2.5 px-1 text-sm font-semibold uppercase tracking-wider text-white/70">
          {t('queue.nowServing')}
        </h2>
        {serving.length === 0 ? (
          <p className="rounded-3xl bg-white/8 px-4 py-5 text-center text-white/70 ring-1 ring-white/10">-</p>
        ) : (
          <ul className="grid grid-cols-2 gap-3">
            {serving.map((e) => (
              <li key={e.id} className="rounded-3xl bg-white/12 p-4 ring-1 ring-white/15">
                <p className="text-4xl font-semibold tracking-tight tabular-nums text-brass-bright">{e.token}</p>
                <p className="mt-1 truncate font-semibold">{e.id === ticket?.id ? t('publicQueue.you') : e.name}</p>
                <p className="mt-1 flex items-center gap-1.5 text-sm text-white/75">
                  <Avatar name={staffName(e.staffId) || '?'} className="h-5 w-5 text-[10px] ring-0" />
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
          <span className="normal-case tracking-normal">{t('queue.waiting', { count: waiting.length })}</span>
        </h2>
        {waiting.length === 0 ? (
          <p className="rounded-3xl bg-white/8 px-4 py-8 text-center text-white/80 ring-1 ring-white/10">
            {t('queue.empty')}
          </p>
        ) : (
          <ul className="divide-y divide-white/10 rounded-3xl bg-white/8 px-4 ring-1 ring-white/10">
            {waiting.map((e) => {
              const isMine = e.id === ticket?.id;
              return (
                <li key={e.id} className="flex items-center gap-3 py-3">
                  <span
                    className={`flex h-11 min-w-11 shrink-0 items-center justify-center rounded-2xl px-2 text-lg font-semibold tabular-nums ${
                      isMine ? 'bg-brass-bright text-brand-deep' : 'bg-white/12 text-brass-bright'
                    }`}
                  >
                    {e.token}
                  </span>
                  <span className="min-w-0 flex-1 truncate font-semibold">{isMine ? t('publicQueue.you') : e.name}</span>
                  <span className="shrink-0 text-sm text-white/80">{placeLabel(t, e, waits)}</span>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {!active && (
        <button
          type="button"
          className="sticky bottom-4 mt-6 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl bg-brass-bright px-5 text-lg font-semibold text-brand-deep shadow-lift transition duration-150 active:scale-[0.98]"
          onClick={() => setJoining(true)}
        >
          <UserPlus aria-hidden="true" className="h-5 w-5" />
          {t('queue.joinSelf')}
        </button>
      )}
    </div>
  );
}
