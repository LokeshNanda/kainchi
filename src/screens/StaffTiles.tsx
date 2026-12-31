import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Salon, type Staff } from '../db';
import { currentLang, setLang } from '../i18n';

const TILE_COLOURS = ['bg-teal-700', 'bg-indigo-700', 'bg-amber-700', 'bg-rose-700', 'bg-sky-700', 'bg-emerald-700'];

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

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-5">
      <header className="mb-6 flex items-center justify-between gap-3">
        <p className="truncate font-semibold text-stone-600">{salon.name}</p>
        <button
          type="button"
          className="shrink-0 rounded-full border border-stone-300 bg-white px-4 py-2 font-semibold"
          onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
        >
          {lang === 'en' ? 'हिन्दी' : 'English'}
        </button>
      </header>
      <h1 className="mb-5 text-3xl font-bold">{t('counter.who')}</h1>
      <div className="grid grid-cols-2 gap-4">
        {staff?.map((s, i) => (
          <button
            key={s.id}
            type="button"
            onClick={() => onPick(s)}
            className="flex flex-col items-center gap-3 rounded-2xl bg-white p-5 shadow-sm active:scale-95"
          >
            <span
              aria-hidden="true"
              className={`flex h-20 w-20 items-center justify-center rounded-full text-4xl font-bold text-white ${
                TILE_COLOURS[i % TILE_COLOURS.length]
              }`}
            >
              {s.name.charAt(0).toUpperCase()}
            </span>
            <span className="max-w-full truncate text-xl font-semibold">{s.name}</span>
          </button>
        ))}
      </div>
      <div className="mt-auto pt-8 text-center">
        <button
          type="button"
          className="rounded-full border border-stone-300 bg-white px-6 py-3 font-semibold text-stone-700"
          onClick={onOwner}
        >
          {t('counter.owner')}
        </button>
      </div>
    </div>
  );
}
