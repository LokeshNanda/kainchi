import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { UserPlus } from 'lucide-react';
import type { QueueEntry, Salon, Staff } from '../db';
import { joinQueue } from '../lib/queue';
import { Avatar, ErrorNote, Field, btnPrimary, chip, inputClass } from '../ui';

interface Props {
  salon: Salon;
  /** Staff the customer can ask for. */
  staff: Staff[];
  submitLabel: string;
  onJoined: (entry: QueueEntry) => void;
}

/** Name, optional phone and staff preference for a customer joining the queue. */
export default function QueueJoin({ salon, staff, submitLabel, onJoined }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferred, setPreferred] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!name.trim()) return setError(t('queue.errName'));
    setBusy(true);
    try {
      onJoined(await joinQueue({ salon, name, phone, preferredStaffId: preferred }));
    } finally {
      setBusy(false);
    }
  }

  return (
    <form
      className="flex flex-1 flex-col gap-5"
      onSubmit={(e) => {
        e.preventDefault();
        void submit();
      }}
    >
      <Field label={t('queue.name')}>
        <input
          className={inputClass}
          value={name}
          onChange={(e) => {
            setName(e.target.value);
            setError(null);
          }}
          autoComplete="off"
          autoFocus
        />
      </Field>
      <Field label={t('queue.phone')}>
        <input
          className={inputClass}
          type="tel"
          inputMode="tel"
          maxLength={13}
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          autoComplete="off"
        />
      </Field>
      <div>
        <p className="mb-1.5 px-1 text-sm font-semibold">{t('queue.prefer')}</p>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label={t('queue.prefer')}>
          <button
            type="button"
            role="radio"
            aria-checked={preferred === null}
            className={`${chip(preferred === null)} min-h-12`}
            onClick={() => setPreferred(null)}
          >
            {t('queue.anyone')}
          </button>
          {staff.map((s) => (
            <button
              key={s.id}
              type="button"
              role="radio"
              aria-checked={preferred === s.id}
              className={`${chip(preferred === s.id)} flex min-h-12 items-center gap-2 py-2 pl-2`}
              onClick={() => setPreferred(s.id)}
            >
              <Avatar name={s.name} className="h-8 w-8 text-sm" />
              {s.name}
            </button>
          ))}
        </div>
      </div>
      <ErrorNote text={error} />
      <button type="submit" disabled={busy} className={`${btnPrimary} mt-auto`}>
        <UserPlus aria-hidden="true" className="h-5 w-5 text-brass-bright" />
        {submitLabel}
      </button>
    </form>
  );
}
