import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ChevronRight } from 'lucide-react';
import { db, type Salon, type Staff } from '../db';
import { Avatar, Screen, TopBar, card } from '../ui';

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
    <Screen>
      <TopBar title={t('owner.pickStaff')} backLabel={t('common.back')} onBack={onBack} />
      <ul className="space-y-3">
        {staff?.map((s) => (
          <li key={s.id}>
            <button
              type="button"
              onClick={() => onPick(s)}
              className={`${card} flex w-full items-center gap-4 p-4 text-left transition duration-150 active:scale-[0.98] active:bg-brand-soft`}
            >
              <Avatar name={s.name} className="h-14 w-14 text-2xl" />
              <span className="min-w-0 flex-1 truncate text-xl font-semibold">{s.name}</span>
              <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
            </button>
          </li>
        ))}
      </ul>
    </Screen>
  );
}
