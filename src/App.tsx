import { useEffect, useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Bill, type Salon, type Staff } from './db';
import { businessDate } from './lib/businessDate';
import { hashPin, newSalt } from './lib/pin';
import { isUsable, licenseState, localToday } from './lib/license';
import { startSync, useSyncStatus } from './lib/sync';
import { Checking, Locked, NotRegistered, Welcome } from './screens/Access';
import Setup from './screens/Setup';
import StaffTiles from './screens/StaffTiles';
import PinPad from './screens/PinPad';
import NewEntry from './screens/NewEntry';
import Saved from './screens/Saved';
import MyDay from './screens/MyDay';
import OwnerToday from './screens/OwnerToday';
import CorrectEntry from './screens/CorrectEntry';
import CloseDay from './screens/CloseDay';
import Settings from './screens/Settings';
import PickStaff from './screens/PickStaff';
import Reports from './screens/Reports';
import Queue from './screens/Queue';
import QueueBoard from './screens/QueueBoard';

type View =
  | { name: 'tiles' }
  | { name: 'pin'; staff: Staff }
  | { name: 'entry'; staff: Staff }
  | { name: 'saved'; staff: Staff; bill: Bill }
  | { name: 'myday'; staff: Staff }
  | { name: 'ownerPin' }
  | { name: 'owner'; date: string }
  | { name: 'correct'; bill: Bill; date: string }
  | { name: 'close'; date: string }
  | { name: 'settings' }
  | { name: 'reports' }
  | { name: 'ownerPick' }
  | { name: 'ownerEntry'; staff: Staff }
  // The queue opens from the counter and from the owner's Today, and goes back to where it came from.
  | { name: 'queue'; from: 'tiles' | 'owner' }
  | { name: 'board'; from: 'tiles' | 'owner' };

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
  useEffect(() => startSync(), []);
  const sync = useSyncStatus();
  // undefined while loading, null when this device has no salon yet.
  const salon = useLiveQuery(async () => (await db.salon.toCollection().first()) ?? null);

  if (salon === undefined) {
    return <p className="p-6 text-muted">{t('common.loading')}</p>;
  }
  // With a server, salons are created by an admin: an owner signs in first and
  // needs a usable licence. Without one (local development) the app is open.
  if (sync.available) {
    const license = sync.account?.license ?? null;
    const usable = license === null || isUsable(licenseState(license, localToday()));
    if (salon === null) {
      if (!sync.email) return <Welcome />;
      if (!sync.ready || (sync.state === 'error' && !sync.account)) return <Checking sync={sync} />;
      if (!license) return <NotRegistered sync={sync} />;
      if (!usable) return <Locked license={license} />;
      return <Setup initialName={license.salonName} />;
    }
    // A salon already on this phone keeps working signed out or offline, on the licence last seen.
    if (license && !usable) return <Locked license={license} />;
    if (sync.email && sync.account && !license) return <NotRegistered sync={sync} />;
  }
  if (salon === null) {
    return <Setup />;
  }
  const today = () => businessDate(new Date(), salon.dayCutoffTime);
  const ownerOnly = salon.entryMode === 'owner_only';

  switch (view.name) {
    case 'tiles':
      return (
        <StaffTiles
          salon={salon}
          onPick={(staff) => setView({ name: 'pin', staff })}
          onOwner={() => setView({ name: 'ownerPin' })}
          onQueue={() => setView({ name: 'queue', from: 'tiles' })}
        />
      );
    case 'pin':
      return (
        <PinPad
          title={view.staff.name}
          avatarName={view.staff.name}
          subtitle={t('pin.enter')}
          // The owner's own tile opens with the owner PIN, so they have one PIN to remember.
          verify={async (pin) =>
            view.staff.isOwner
              ? verifyOwnerPin(salon, pin)
              : (await hashPin(pin, view.staff.pinSalt)) === view.staff.pinHash
          }
          // When only the owner enters bills, staff sign in to look at their own day.
          onSuccess={() =>
            setView(ownerOnly ? { name: 'myday', staff: view.staff } : { name: 'entry', staff: view.staff })
          }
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
        <MyDay
          salon={salon}
          staff={view.staff}
          readOnly={ownerOnly}
          onBack={() => setView(ownerOnly ? { name: 'tiles' } : { name: 'entry', staff: view.staff })}
        />
      );
    case 'ownerPin':
      return (
        <PinPad
          title={t('counter.owner')}
          subtitle={salon.ownerPinHash ? t('pin.enter') : t('pin.choose')}
          verify={(pin) => verifyOwnerPin(salon, pin)}
          onSuccess={() => setView({ name: 'owner', date: today() })}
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
          onNewEntry={() => setView({ name: 'ownerPick' })}
          onCloseDay={() => setView({ name: 'close', date: view.date })}
          onSettings={() => setView({ name: 'settings' })}
          onReports={() => setView({ name: 'reports' })}
          onQueue={() => setView({ name: 'queue', from: 'owner' })}
          onExit={() => setView({ name: 'tiles' })}
        />
      );
    case 'correct':
      return (
        <CorrectEntry salon={salon} bill={view.bill} onDone={() => setView({ name: 'owner', date: view.date })} />
      );
    case 'close':
      return <CloseDay salon={salon} date={view.date} onDone={() => setView({ name: 'owner', date: view.date })} />;
    case 'settings':
      return <Settings salon={salon} onBack={() => setView({ name: 'owner', date: today() })} />;
    case 'reports':
      return <Reports salon={salon} onBack={() => setView({ name: 'owner', date: today() })} />;
    case 'ownerPick':
      return (
        <PickStaff
          salon={salon}
          onPick={(staff) => setView({ name: 'ownerEntry', staff })}
          onBack={() => setView({ name: 'owner', date: today() })}
        />
      );
    case 'queue':
      return (
        <Queue
          salon={salon}
          onBack={() => setView(view.from === 'owner' ? { name: 'owner', date: today() } : { name: 'tiles' })}
          onBoard={() => setView({ name: 'board', from: view.from })}
        />
      );
    case 'board':
      return <QueueBoard salon={salon} onBack={() => setView({ name: 'queue', from: view.from })} />;
    case 'ownerEntry':
      // The owner enters a bill on a staff member's behalf and lands back on Today.
      return (
        <NewEntry
          salon={salon}
          staff={view.staff}
          onSaved={() => setView({ name: 'owner', date: today() })}
          onExit={() => setView({ name: 'owner', date: today() })}
        />
      );
  }
}
