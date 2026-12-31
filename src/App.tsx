import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type Staff } from './db';
import Setup from './screens/Setup';
import StaffTiles from './screens/StaffTiles';
import PinPad from './screens/PinPad';
import NewEntry from './screens/NewEntry';
import Saved from './screens/Saved';
import MyDay from './screens/MyDay';

type View =
  | { name: 'tiles' }
  | { name: 'pin'; staff: Staff }
  | { name: 'entry'; staff: Staff }
  | { name: 'saved'; staff: Staff; bill: Bill }
  | { name: 'myday'; staff: Staff };

export default function App() {
  const { t } = useTranslation();
  const [view, setView] = useState<View>({ name: 'tiles' });
  // undefined while loading, null when this device has no salon yet.
  const salon = useLiveQuery(async () => (await db.salon.toCollection().first()) ?? null);

  if (salon === undefined) {
    return <p className="p-6 text-stone-500">{t('common.loading')}</p>;
  }
  if (salon === null) {
    return <Setup />;
  }

  switch (view.name) {
    case 'tiles':
      return <StaffTiles salon={salon} onPick={(staff) => setView({ name: 'pin', staff })} />;
    case 'pin':
      return (
        <PinPad
          staff={view.staff}
          onSuccess={() => setView({ name: 'entry', staff: view.staff })}
          onBack={() => setView({ name: 'tiles' })}
        />
      );
    case 'entry':
      return (
        <NewEntry
          salon={salon}
          staff={view.staff}
          onSaved={(bill) => setView({ name: 'saved', staff: view.staff, bill })}
          onMyDay={() => setView({ name: 'myday', staff: view.staff })}
          onExit={() => setView({ name: 'tiles' })}
        />
      );
    case 'saved':
      return (
        <Saved
          bill={view.bill}
          onDone={() => setView({ name: 'tiles' })}
          onUndone={() => setView({ name: 'entry', staff: view.staff })}
        />
      );
    case 'myday':
      return (
        <MyDay salon={salon} staff={view.staff} onBack={() => setView({ name: 'entry', staff: view.staff })} />
      );
  }
}
