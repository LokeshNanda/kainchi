import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Salon, type Staff } from '../db';

interface Props {
  salon: Salon;
  onPick: (staff: Staff) => void;
  onBack: () => void;
}

/** The owner chooses whose work a new entry is for. No PIN: the owner is already signed in. */
export default function PickStaff({ salon, onPick, onBack }: Props) {
  const { t } = useTranslation();
  const staff = useLiveQuery(
    async () => (await db.staff.where('salonId').equals(salon.id).sortBy('sortOrder')).filter((s) => s.active),
    [salon.id],
  );

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <button type="button" className="self-start py-2 text-lg font-semibold text-teal-800" onClick={onBack}>
        ‹ {t('common.back')}
      </button>
      <h1 className="my-4 text-2xl font-bold">{t('owner.pickStaff')}</h1>
      <ul className="space-y-3">
        {staff?.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className="w-full rounded-2xl bg-white p-5 text-left text-xl font-semibold shadow-sm active:bg-stone-100"
            >
              {s.name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
