import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Clock, Coffee, Footprints, MonitorSmartphone, Trash2, Undo2, UserPlus, UserX, Users } from 'lucide-react';
import type { Salon } from '../db';
import {
  backToWaiting,
  joinQueue,
  markLeft,
  markNotHere,
  roundWait,
  setAway,
  startServing,
  startWalkIn,
} from '../lib/queue';
import { Avatar, EmptyState, Screen, SectionTitle, TopBar, btnPrimary, card } from '../ui';
import QueueJoin from './QueueJoin';
import { useQueue } from './useQueue';

interface Props {
  salon: Salon;
  onBack: () => void;
  /** Opens the screen meant to face customers. */
  onBoard: () => void;
}

const pill = 'flex min-h-11 items-center gap-1.5 rounded-full px-3.5 text-sm font-semibold transition active:scale-[0.97]';

export function waitLabel(t: (key: string, options?: Record<string, unknown>) => string, minutes: number): string {
  return minutes <= 0 ? t('queue.next') : t('queue.aboutMin', { count: roundWait(minutes) });
}

/** What to show beside a waiting customer: their wait, or that they were called and were not there. */
export function placeLabel(
  t: (key: string, options?: Record<string, unknown>) => string,
  entry: { id: string; missedAt?: string | null },
  waits: Map<string, number>,
): string {
  return entry.missedAt ? t('queue.notHere') : waitLabel(t, waits.get(entry.id) ?? 0);
}

/** The counter's view of the queue: add walk-ins, call the next one, tidy up. */
export default function Queue({ salon, onBack, onBoard }: Props) {
  const { t } = useTranslation();
  const queue = useQueue(salon);
  const [adding, setAdding] = useState(false);
  // The waiting customer whose "who is taking them" choices are open.
  const [calling, setCalling] = useState<string | null>(null);

  const everyone = [...queue.staff, ...queue.away];
  const staffName = (id: string | null) => everyone.find((s) => s.id === id)?.name ?? '';
  const busy = new Set(queue.serving.map((e) => e.staffId));
  const servingBy = (staffId: string) => queue.serving.find((e) => e.staffId === staffId);

  if (adding) {
    return (
      <Screen>
        <TopBar title={t('queue.add')} backLabel={t('common.back')} onBack={() => setAdding(false)} />
        <QueueJoin
          staff={queue.staff}
          services={queue.pickable(true)}
          submitLabel={t('queue.join')}
          onSubmit={async (values) => {
            await joinQueue({ salon, ...values });
            setAdding(false);
          }}
        />
      </Screen>
    );
  }

  return (
    <Screen>
      <TopBar
        title={t('queue.title')}
        backLabel={t('common.back')}
        onBack={onBack}
        right={
          <button
            type="button"
            className={`${pill} bg-surface shadow-card ring-1 ring-ink/5`}
            onClick={onBoard}
          >
            <MonitorSmartphone aria-hidden="true" className="h-4 w-4 text-brand" />
            {t('queue.board')}
          </button>
        }
      />

      <dl className="mb-6 grid grid-cols-2 gap-3">
        <div className={`${card} p-4`}>
          <dt className="flex items-center gap-1.5 text-sm text-muted">
            <Users aria-hidden="true" className="h-4 w-4" />
            {t('queue.waitingHeading')}
          </dt>
          <dd className="mt-1 text-3xl font-semibold tracking-tight tabular-nums" data-testid="queue-waiting">
            {queue.waiting.length}
          </dd>
        </div>
        <div className={`${card} p-4`}>
          <dt className="flex items-center gap-1.5 text-sm text-muted">
            <Clock aria-hidden="true" className="h-4 w-4 shrink-0" />
            <span className="truncate">{t('queue.newWait')}</span>
          </dt>
          <dd className="mt-1 text-xl font-semibold leading-9 tracking-tight" data-testid="queue-new-wait">
            {queue.newcomerWait <= 0
              ? t('queue.noWait')
              : t('queue.aboutMin', { count: roundWait(queue.newcomerWait) })}
          </dd>
        </div>
      </dl>

      {queue.serving.length > 0 && (
        <section className="mb-6">
          <SectionTitle>{t('queue.nowServing')}</SectionTitle>
          <ul className={`${card} divide-y divide-line/70 px-4`}>
            {queue.serving.map((e) => (
              <li key={e.id} className="py-3.5" data-testid="queue-serving">
                <div className="flex items-center gap-3">
                  <Token n={e.token} tone="brass" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.name}</p>
                    <p className="flex items-center gap-1.5 text-sm text-muted">
                      <Avatar name={staffName(e.staffId)} className="h-5 w-5 text-[10px] ring-0" />
                      <span className="truncate">{staffName(e.staffId)}</span>
                    </p>
                  </div>
                </div>
                <div className="mt-2.5 flex gap-2 pl-14">
                  <button type="button" className={`${pill} bg-ink/6 text-ink`} onClick={() => void backToWaiting(e.id)}>
                    <Undo2 aria-hidden="true" className="h-4 w-4" />
                    {t('queue.backToWaiting')}
                  </button>
                  <button
                    type="button"
                    className={`${pill} bg-danger-soft text-danger`}
                    onClick={() => void markLeft(e.id)}
                  >
                    {t('queue.left')}
                  </button>
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}

      <section className="flex-1">
        <SectionTitle>{t('queue.waitingHeading')}</SectionTitle>
        {queue.loaded && queue.waiting.length === 0 && (
          <EmptyState icon={<Users className="h-6 w-6" />} text={t('queue.empty')} />
        )}
        {queue.waiting.length > 0 && (
          <ul className={`${card} divide-y divide-line/70 px-4`}>
            {queue.waiting.map((e) => (
              <li key={e.id} className="py-3.5" data-testid="queue-waiting-row">
                <div className="flex items-center gap-3">
                  <Token n={e.token} tone="brand" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{e.name}</p>
                    <p className="truncate text-sm text-muted">
                      {placeLabel(t, e, queue.waits)}
                      {e.preferredStaffId && staffName(e.preferredStaffId)
                        ? ` · ${t('queue.wants', { name: staffName(e.preferredStaffId) })}`
                        : ''}
                    </p>
                    {queue.pickedText(e) && (
                      <p className="truncate text-sm text-brand" data-testid="queue-picked">
                        {queue.pickedText(e)}
                      </p>
                    )}
                  </div>
                  <button
                    type="button"
                    aria-label={t('queue.callLabel', { name: e.name })}
                    aria-expanded={calling === e.id}
                    className={`${pill} ${calling === e.id ? 'bg-ink/6 text-ink' : 'bg-brand text-white'}`}
                    onClick={() => setCalling(calling === e.id ? null : e.id)}
                  >
                    {t('queue.call')}
                  </button>
                </div>
                {calling === e.id && (
                  <div className="mt-3 animate-rise rounded-2xl bg-canvas p-3">
                    <p className="mb-2 px-1 text-sm font-semibold">{t('queue.startWith')}</p>
                    <div className="flex flex-wrap gap-2">
                      {queue.staff.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          disabled={busy.has(s.id)}
                          className="flex min-h-12 items-center gap-2 rounded-2xl bg-surface py-2 pl-2 pr-4 font-semibold ring-1 ring-line transition active:scale-[0.97] active:bg-brand-soft disabled:opacity-40"
                          onClick={async () => {
                            await startServing(e.id, s.id);
                            setCalling(null);
                          }}
                        >
                          <Avatar name={s.name} className="h-8 w-8 text-sm" />
                          {s.name}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex flex-wrap gap-x-5">
                      {/* Called and not in the shop: passed over once, with their token kept. */}
                      {!e.missedAt && (
                        <button
                          type="button"
                          className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-ink"
                          onClick={async () => {
                            await markNotHere(e.id);
                            setCalling(null);
                          }}
                        >
                          <UserX aria-hidden="true" className="h-4 w-4" />
                          {t('queue.notHere')}
                        </button>
                      )}
                      <button
                        type="button"
                        className="flex min-h-11 items-center gap-2 px-1 text-sm font-semibold text-danger"
                        onClick={async () => {
                          await markLeft(e.id);
                          setCalling(null);
                        }}
                      >
                        <Trash2 aria-hidden="true" className="h-4 w-4" />
                        {t('queue.remove')}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {everyone.length > 0 && (
        <section className="mt-6">
          <SectionTitle>{t('owner.staffHeading')}</SectionTitle>
          <ul className={`${card} divide-y divide-line/70 px-4`}>
            {everyone.map((s) => {
              const away = queue.away.includes(s);
              const customer = servingBy(s.id);
              return (
                <li key={s.id} className="flex items-center gap-3 py-3" data-testid="queue-staff">
                  <Avatar name={s.name} className={`h-10 w-10 text-base ${away ? 'opacity-40 grayscale' : ''}`} />
                  <div className="min-w-0 flex-1">
                    <p className={`truncate font-semibold ${away ? 'text-faint' : ''}`}>{s.name}</p>
                    <p className="truncate text-sm text-muted">
                      {away
                        ? t('queue.away')
                        : customer
                          ? t('queue.servingToken', { token: customer.token })
                          : t('queue.free')}
                    </p>
                  </div>
                  {/* A customer who did not join the queue still fills the chair. */}
                  {!away && !customer && (
                    <button
                      type="button"
                      aria-label={t('queue.walkInFor', { name: s.name })}
                      className={`${pill} bg-brand-soft text-brand`}
                      onClick={() => void startWalkIn({ salon, staffId: s.id, name: t('queue.walkIn') })}
                    >
                      <Footprints aria-hidden="true" className="h-4 w-4" />
                      {t('queue.walkIn')}
                    </button>
                  )}
                  {!customer && (
                    <button
                      type="button"
                      aria-label={t(away ? 'queue.markBack' : 'queue.markAway', { name: s.name })}
                      className={`${pill} ${away ? 'bg-brand text-white' : 'bg-ink/6 text-ink'}`}
                      onClick={() => void setAway(s.id, away ? null : queue.date)}
                    >
                      {away ? <Undo2 aria-hidden="true" className="h-4 w-4" /> : <Coffee aria-hidden="true" className="h-4 w-4" />}
                      {t(away ? 'queue.backAtWork' : 'queue.away')}
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </section>
      )}

      <button type="button" className={`${btnPrimary} sticky bottom-4 mt-6`} onClick={() => setAdding(true)}>
        <UserPlus aria-hidden="true" className="h-5 w-5 text-brass-bright" />
        {t('queue.add')}
      </button>
    </Screen>
  );
}

export function Token({ n, tone }: { n: number; tone: 'brand' | 'brass' }) {
  return (
    <span
      className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl text-lg font-semibold tabular-nums ${
        tone === 'brand' ? 'bg-brand-soft text-brand' : 'bg-brass-soft text-brass'
      }`}
    >
      {n}
    </span>
  );
}
