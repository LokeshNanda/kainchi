import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type Salon, type Staff } from './db';
import { businessDate } from './lib/businessDate';
import { hashPin, newSalt } from './lib/pin';
import Setup from './screens/Setup';
import StaffTiles from './screens/StaffTiles';
import PinPad from './screens/PinPad';
import NewEntry from './screens/NewEntry';
import Saved from './screens/Saved';
import MyDay from './screens/MyDay';
import OwnerToday from './screens/OwnerToday';
import CorrectEntry from './screens/CorrectEntry';

type View =
  | { name: 'tiles' }
  | { name: 'pin'; staff: Staff }
  | { name: 'entry'; staff: Staff }
  | { name: 'saved'; staff: Staff; bill: Bill }
  | { name: 'myday'; staff: Staff }
  | { name: 'ownerPin' }
  | { name: 'owner'; date: string }
  | { name: 'correct'; bill: Bill; date: string };

/** Checks the owner PIN. A salon set up before owner PINs existed has none, so the first entry sets it. */
async function verifyOwnerPin(salon: Salon, pin: string): Promise<boolean> {
  if (!salon.ownerPinHash || !salon.ownerPinSalt) {
    const ownerPinSalt = newSalt();
    await db.salon.update(salon.id, { ownerPinSalt, ownerPinHash: await hashPin(pin, ownerPinSalt) });
    return true;
  }
  return (await hashPin(pin, salon.ownerPinSalt)) === salon.ownerPinHash;
}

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
      return (
        <StaffTiles
          salon={salon}
          onPick={(staff) => setView({ name: 'pin', staff })}
          onOwner={() => setView({ name: 'ownerPin' })}
        />
      );
    case 'pin':
      return (
        <PinPad
          title={view.staff.name}
          subtitle={t('pin.enter')}
          verify={async (pin) => (await hashPin(pin, view.staff.pinSalt)) === view.staff.pinHash}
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
    case 'ownerPin':
      return (
        <PinPad
          title={t('counter.owner')}
          subtitle={salon.ownerPinHash ? t('pin.enter') : t('pin.choose')}
          verify={(pin) => verifyOwnerPin(salon, pin)}
          onSuccess={() => setView({ name: 'owner', date: businessDate(new Date(), salon.dayCutoffTime) })}
          onBack={() => setView({ name: 'tiles' })}
        />
      );
    case 'owner':
      return (
        <OwnerToday
          salon={salon}
          date={view.date}
          onDate={(date) => setView({ name: 'owner', date })}
          onCorrect={(bill) => setView({ name: 'correct', bill, date: view.date })}
          onExit={() => setView({ name: 'tiles' })}
        />
      );
    case 'correct':
      return (
        <CorrectEntry salon={salon} bill={view.bill} onDone={() => setView({ name: 'owner', date: view.date })} />
      );
  }
}
