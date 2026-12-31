import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Languages, LockKeyhole } from 'lucide-react';
import { db, type Salon, type Staff } from '../db';
import { currentLang, setLang } from '../i18n';
import { Avatar, BrandMark, Screen, card } from '../ui';

interface Props {
  salon: Salon;
  onPick: (staff: Staff) => void;
  onOwner: () => void;
}

export default function StaffTiles({ salon, onPick, onOwner }: Props) {
  const { t } = useTranslation();
  const staff = useLiveQuery(
    async () => (await db.staff.where('salonId').equals(salon.id).sortBy('sortOrder')).filter((s) => s.active),
    [salon.id],
  );
  const lang = currentLang();
  const dateLabel = new Date().toLocaleDateString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  });

  return (
    <Screen>
      <header className="mb-8 flex items-center gap-3">
        <BrandMark />
        <div className="min-w-0 flex-1">
          <p className="truncate text-lg font-semibold leading-tight tracking-tight">{salon.name}</p>
          <p className="truncate text-sm text-muted">{dateLabel}</p>
        </div>
        <button
          type="button"
          className="flex min-h-11 shrink-0 items-center gap-2 rounded-full bg-surface px-4 text-sm font-semibold shadow-card ring-1 ring-ink/5 transition active:bg-canvas"
          onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
        >
          <Languages aria-hidden="true" className="h-4 w-4 text-brand" />
          {lang === 'en' ? 'हिन्दी' : 'English'}
        </button>
      </header>

      <h1 className="mb-5 text-3xl font-semibold tracking-tight">{t('counter.who')}</h1>
      <div className="grid grid-cols-2 gap-4">
        {staff?.map((s) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s)}
            className={`${card} flex flex-col items-center gap-3 px-4 py-6 transition duration-150 active:scale-[0.97] active:bg-brand-soft`}
          >
            <Avatar name={s.name} className="h-20 w-20 text-4xl shadow-card" />
            <span className="max-w-full truncate text-lg font-semibold">{s.name}</span>
          </button>
        ))}
      </div>

      <div className="mt-auto flex justify-center pt-10">
        <button
          type="button"
          className="flex min-h-12 items-center gap-2 rounded-full bg-ink px-6 font-semibold text-white transition active:bg-ink/85"
          onClick={onOwner}
        >
          <LockKeyhole aria-hidden="true" className="h-4 w-4 text-brass-bright" />
          {t('counter.owner')}
        </button>
      </div>
    </Screen>
  );
}
