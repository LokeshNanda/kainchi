import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, UserPlus } from 'lucide-react';
import { formatRupees } from '../lib/money';
import { Avatar, ErrorNote, Field, btnPrimary, chip, inputClass } from '../ui';

export interface JoinValues {
  name: string;
  phone: string | null;
  preferredStaffId: string | null;
  serviceIds: string[];
}

export interface PickableService {
  id: string;
  label: string;
  /** Null hides the price. */
  pricePaise: number | null;
}

interface Props {
  /** Staff the customer can ask for. */
  staff: { id: string; name: string }[];
  /** Services the customer can say they want. Picking is optional. */
  services?: PickableService[];
  submitLabel: string;
  /** Adds the customer. A rejected promise shows its message under the form. */
  onSubmit: (values: JoinValues) => Promise<void>;
}

/** Name, optional phone, wanted services and staff preference for a customer joining the queue. */
export default function QueueJoin({ staff, services = [], submitLabel, onSubmit }: Props) {
  const { t } = useTranslation();
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [preferred, setPreferred] = useState<string | null>(null);
  const [picked, setPicked] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit() {
    if (busy) return;
    if (!name.trim()) return setError(t('queue.errName'));
    setBusy(true);
    try {
      await onSubmit({ name: name.trim(), phone: phone.trim() || null, preferredStaffId: preferred, serviceIds: picked });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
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
          maxLength={40}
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
      {services.length > 0 && (
        <div>
          <p className="mb-1.5 px-1 text-sm font-semibold">{t('queue.pickServices')}</p>
          <div className="flex flex-wrap gap-2" role="group" aria-label={t('queue.pickServices')}>
            {services.map((s) => {
              const on = picked.includes(s.id);
              return (
                <button
                  key={s.id}
                  type="button"
                  aria-pressed={on}
                  className={`${chip(on)} flex min-h-12 items-center gap-2`}
                  onClick={() => setPicked((list) => (on ? list.filter((id) => id !== s.id) : [...list, s.id]))}
                >
                  {on && <Check aria-hidden="true" className="h-4 w-4" strokeWidth={3} />}
                  {s.label}
                  {s.pricePaise !== null && (
                    <span className={`tabular-nums ${on ? 'opacity-80' : 'text-muted'}`}>{formatRupees(s.pricePaise)}</span>
                  )}
                </button>
              );
            })}
          </div>
          <p className="mt-1.5 px-1 text-sm text-muted">{t('queue.pickServicesHint')}</p>
        </div>
      )}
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
