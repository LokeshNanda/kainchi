import { useCallback, useEffect, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowLeft, LogOut, Plus, RefreshCw, Search, ShieldCheck, Store, Users } from 'lucide-react';
import {
  fetchOverview,
  saveLicense,
  setAdmin,
  type AdminOverview,
  type AdminSalon,
  type LicenseInput,
} from '../lib/admin';
import { toLocalDate } from '../lib/businessDate';
import { licenseState, localToday, type LicenseState } from '../lib/license';
import { signOut, startSync, syncNow, useSyncStatus } from '../lib/sync';
import {
  BrandMark,
  ErrorNote,
  Field,
  Notice,
  Toggle,
  btnDark,
  btnQuiet,
  btnSecondary,
  card,
  chip,
  inputClass,
  segment,
  segmentTrack,
} from '../ui';
import SignIn from './SignIn';

/**
 * The page for whoever runs Kainchi, at /admin: register salons, set their
 * plan and end date, pause them, and choose who else is an admin. It is in
 * English only, and shows nothing of a salon's bills, income or staff.
 */

const shortDate = (date: string) =>
  toLocalDate(date).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' });

const shortDay = (iso: string | null) =>
  iso ? new Date(iso).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : 'Never';

function addDays(date: string, days: number): string {
  const d = toLocalDate(date);
  d.setDate(d.getDate() + days);
  return localToday(d);
}

function addMonths(date: string, months: number): string {
  const d = toLocalDate(date);
  d.setMonth(d.getMonth() + months);
  return localToday(d);
}

type Group = 'active' | 'ending' | 'expired' | 'suspended';

function groupOf(state: LicenseState): Group {
  if (state.kind === 'suspended') return 'suspended';
  if (state.kind === 'expired') return 'expired';
  return state.kind === 'ok' ? 'active' : 'ending';
}

const GROUPS: { key: Group; label: string; badge: string }[] = [
  { key: 'active', label: 'Active', badge: 'bg-brand-soft text-brand-deep' },
  { key: 'ending', label: 'Ending soon', badge: 'bg-warn-soft text-warn' },
  { key: 'expired', label: 'Expired', badge: 'bg-danger-soft text-danger' },
  { key: 'suspended', label: 'On hold', badge: 'bg-ink/8 text-ink' },
];

function stateLabel(state: LicenseState): string {
  switch (state.kind) {
    case 'ok':
      return 'Active';
    case 'ending':
      return state.daysLeft === 0 ? 'Ends today' : `Ends in ${state.daysLeft}d`;
    case 'grace':
      return 'Ended, in grace days';
    case 'expired':
      return 'Expired';
    case 'suspended':
      return 'On hold';
  }
}

function Shell({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="mx-auto min-h-full max-w-3xl px-5 pb-10 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="mb-6 flex items-center gap-3">
        <BrandMark className="h-10 w-10" />
        <div className="min-w-0 flex-1">
          <h1 className="text-xl font-semibold tracking-tight">Kainchi admin</h1>
        </div>
        {right}
      </header>
      {children}
    </div>
  );
}

function Centered({ children }: { children: ReactNode }) {
  return <div className="mx-auto flex max-w-sm flex-col gap-4 py-10 text-center">{children}</div>;
}

const appLink = (
  <a href={import.meta.env.BASE_URL} className="inline-flex min-h-11 items-center justify-center gap-2 font-semibold text-brand">
    <ArrowLeft aria-hidden="true" className="h-4 w-4" />
    Back to the app
  </a>
);

export default function Admin() {
  useEffect(() => startSync(), []);
  const sync = useSyncStatus();

  if (!sync.available) {
    return (
      <Shell>
        <Centered>
          <p className="text-muted">The admin page needs the server settings, and this build has none.</p>
          {appLink}
        </Centered>
      </Shell>
    );
  }
  if (!sync.email) {
    return (
      <Shell>
        <div className="mx-auto max-w-sm space-y-4 py-6">
          <p className="text-center text-muted">Sign in with an admin email.</p>
          <SignIn />
          <div className="text-center">{appLink}</div>
        </div>
      </Shell>
    );
  }
  if (!sync.ready || (sync.state === 'error' && !sync.account)) {
    const failed = sync.ready && sync.state === 'error';
    return (
      <Shell>
        <Centered>
          <p className="text-muted" role="status">
            {failed ? 'Could not reach the server. Check your internet and try again.' : 'Checking your account'}
          </p>
          {failed && (
            <button type="button" className={btnSecondary} onClick={() => void syncNow()}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              Try again
            </button>
          )}
        </Centered>
      </Shell>
    );
  }
  if (!sync.account?.isAdmin) {
    return (
      <Shell>
        <Centered>
          <h2 className="text-2xl font-semibold tracking-tight">Not an admin</h2>
          <p className="text-muted">{sync.email} cannot open this page.</p>
          <button type="button" className={btnQuiet} onClick={() => void signOut()}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            Sign out
          </button>
          {appLink}
        </Centered>
      </Shell>
    );
  }
  return <Console email={sync.email} />;
}

function Console({ email }: { email: string }) {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [tab, setTab] = useState<'salons' | 'people'>('salons');
  // 'new', a salon being edited, or nothing open.
  const [editing, setEditing] = useState<AdminSalon | 'new' | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setData(await fetchOverview());
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <Shell
      right={
        <>
          <button
            type="button"
            aria-label="Refresh"
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-ink/5"
            onClick={() => void load()}
          >
            <RefreshCw aria-hidden="true" className={`h-5 w-5 text-brand ${loading ? 'animate-spin' : ''}`} />
          </button>
          <button
            type="button"
            aria-label="Sign out"
            title={email}
            className="flex h-11 w-11 items-center justify-center rounded-full bg-surface shadow-card ring-1 ring-ink/5"
            onClick={() => void signOut()}
          >
            <LogOut aria-hidden="true" className="h-5 w-5 text-muted" />
          </button>
        </>
      }
    >
      {error && (
        <div className="mb-4">
          <Notice tone="error" role="alert">
            {error}
          </Notice>
        </div>
      )}

      {editing ? (
        <LicenseForm
          salon={editing === 'new' ? null : editing}
          onCancel={() => setEditing(null)}
          onSaved={() => {
            setEditing(null);
            void load();
          }}
        />
      ) : (
        <>
          <div className={`${segmentTrack} mb-5 grid-cols-2`} role="tablist">
            <button type="button" role="tab" aria-selected={tab === 'salons'} className={`${segment(tab === 'salons')} flex items-center justify-center gap-2`} onClick={() => setTab('salons')}>
              <Store aria-hidden="true" className="h-4 w-4" />
              Salons
            </button>
            <button type="button" role="tab" aria-selected={tab === 'people'} className={`${segment(tab === 'people')} flex items-center justify-center gap-2`} onClick={() => setTab('people')}>
              <Users aria-hidden="true" className="h-4 w-4" />
              People
            </button>
          </div>
          {!data ? (
            !error && <p className="py-10 text-center text-muted">Loading</p>
          ) : tab === 'salons' ? (
            <Salons salons={data.salons} onNew={() => setEditing('new')} onEdit={setEditing} />
          ) : (
            <People data={data} me={email} onChanged={load} />
          )}
          <div className="mt-8 text-center">{appLink}</div>
        </>
      )}
    </Shell>
  );
}

function Salons(props: { salons: AdminSalon[]; onNew: () => void; onEdit: (salon: AdminSalon) => void }) {
  const today = localToday();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Group | null>(null);

  const rows = useMemo(
    () => props.salons.map((salon) => ({ salon, state: licenseState(salon, today) })),
    [props.salons, today],
  );
  const counts = useMemo(() => {
    const c: Record<Group, number> = { active: 0, ending: 0, expired: 0, suspended: 0 };
    for (const row of rows) c[groupOf(row.state)] += 1;
    return c;
  }, [rows]);

  const q = query.trim().toLowerCase();
  const shown = rows.filter(
    ({ salon, state }) =>
      (filter === null || groupOf(state) === filter) &&
      (q === '' || salon.salonName.toLowerCase().includes(q) || salon.ownerEmail.includes(q)),
  );

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {GROUPS.map((group) => (
          <button
            key={group.key}
            type="button"
            aria-pressed={filter === group.key}
            className={`${card} p-4 text-left ${filter === group.key ? 'ring-2 ring-brand' : ''}`}
            onClick={() => setFilter(filter === group.key ? null : group.key)}
          >
            <span className="block text-3xl font-semibold tabular-nums" data-testid={`count-${group.key}`}>
              {counts[group.key]}
            </span>
            <span className="text-sm text-muted">{group.label}</span>
          </button>
        ))}
      </div>

      <div className="flex flex-col gap-3 sm:flex-row">
        <label className="relative block flex-1">
          <span className="sr-only">Search salons</span>
          <Search aria-hidden="true" className="pointer-events-none absolute left-4 top-1/2 h-5 w-5 -translate-y-1/2 text-faint" />
          <input
            type="search"
            className={`${inputClass} pl-12`}
            placeholder="Search by salon or email"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
        </label>
        <button type="button" className={btnDark} onClick={props.onNew}>
          <Plus aria-hidden="true" className="h-5 w-5" />
          Add a salon
        </button>
      </div>

      {shown.length === 0 ? (
        <p className="py-10 text-center text-muted">
          {props.salons.length === 0 ? 'No salons yet. Add the first one.' : 'No salons match.'}
        </p>
      ) : (
        <ul className="space-y-3">
          {shown.map(({ salon, state }) => (
            <li key={salon.id}>
              <button type="button" className={`${card} block w-full p-4 text-left active:bg-canvas`} onClick={() => props.onEdit(salon)}>
                <span className="flex items-start justify-between gap-3">
                  <span className="min-w-0">
                    <span className="block truncate text-lg font-semibold">{salon.salonName}</span>
                    <span className="block truncate text-sm text-muted">{salon.ownerEmail}</span>
                  </span>
                  <span className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold ${GROUPS.find((g) => g.key === groupOf(state))!.badge}`}>
                    {stateLabel(state)}
                  </span>
                </span>
                <span className="mt-3 flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
                  <span>{salon.plan === 'paid' ? 'Paid' : 'Trial'}</span>
                  <span>{salon.validUntil ? `Until ${shortDate(salon.validUntil)}` : 'No end date'}</span>
                  <span>{salon.setUp ? `Last used: ${shortDay(salon.lastActivityAt)}` : 'Owner has not set up yet'}</span>
                </span>
                {salon.notes && <span className="mt-2 block truncate text-sm text-faint">{salon.notes}</span>}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function LicenseForm(props: { salon: AdminSalon | null; onCancel: () => void; onSaved: () => void }) {
  const { salon } = props;
  const today = localToday();
  const [form, setForm] = useState<LicenseInput>(() =>
    salon
      ? {
          id: salon.id,
          ownerEmail: salon.ownerEmail,
          salonName: salon.salonName,
          plan: salon.plan,
          validUntil: salon.validUntil,
          suspended: salon.suspended,
          notes: salon.notes,
        }
      : { id: null, ownerEmail: '', salonName: '', plan: 'trial', validUntil: addDays(today, 14), suspended: false, notes: '' },
  );
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const set = (fields: Partial<LicenseInput>) => setForm((f) => ({ ...f, ...fields }));

  // A renewal runs on from the current end date, unless that has already passed.
  const from = form.validUntil && form.validUntil > today ? form.validUntil : today;

  async function submit(e: FormEvent) {
    e.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await saveLicense({ ...form, ownerEmail: form.ownerEmail.trim(), salonName: form.salonName.trim() });
      props.onSaved();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  }

  return (
    <form className={`${card} space-y-5 p-5`} onSubmit={(e) => void submit(e)}>
      <h2 className="text-xl font-semibold tracking-tight">{salon ? 'Edit salon' : 'Add a salon'}</h2>

      <Field
        label="Owner's email"
        hint={
          salon?.setUp
            ? 'Fixed, because the owner has already set up the salon with it.'
            : 'The owner signs in with this email. Only this email can set up the salon.'
        }
      >
        <input
          type="email"
          required
          autoComplete="off"
          disabled={salon?.setUp}
          className={`${inputClass} disabled:bg-canvas disabled:text-muted`}
          value={form.ownerEmail}
          onChange={(e) => set({ ownerEmail: e.target.value })}
        />
      </Field>

      <Field label="Salon name">
        <input
          type="text"
          required
          maxLength={60}
          className={inputClass}
          value={form.salonName}
          onChange={(e) => set({ salonName: e.target.value })}
        />
      </Field>

      <fieldset>
        <legend className="mb-1.5 px-1 text-sm font-semibold">Plan</legend>
        <div className="flex gap-2">
          {(['trial', 'paid'] as const).map((plan) => (
            <button key={plan} type="button" aria-pressed={form.plan === plan} className={chip(form.plan === plan)} onClick={() => set({ plan })}>
              {plan === 'paid' ? 'Paid' : 'Trial'}
            </button>
          ))}
        </div>
      </fieldset>

      <div>
        <Field
          label="Valid until"
          hint="The last day the plan works. The salon keeps working for 3 more days, then stops until renewed. Leave empty for no end date."
        >
          <input
            type="date"
            className={inputClass}
            value={form.validUntil ?? ''}
            onChange={(e) => set({ validUntil: e.target.value || null })}
          />
        </Field>
        <div className="mt-2 flex flex-wrap gap-2">
          <button type="button" className={chip(false)} onClick={() => set({ validUntil: addDays(from, 14) })}>
            + 14 days
          </button>
          <button type="button" className={chip(false)} onClick={() => set({ validUntil: addMonths(from, 1) })}>
            + 1 month
          </button>
          <button type="button" className={chip(false)} onClick={() => set({ validUntil: addMonths(from, 12) })}>
            + 1 year
          </button>
          <button type="button" className={chip(false)} onClick={() => set({ validUntil: null })}>
            No end date
          </button>
        </div>
      </div>

      <div>
        <Toggle label="On hold" checked={form.suspended} onChange={(suspended) => set({ suspended })} />
        <p className="mt-1.5 px-1 text-sm text-muted">
          Stops the app and the customer link for this salon at once. Nothing is deleted.
        </p>
      </div>

      <Field label="Notes" hint="Only admins see this. For example: payment received, phone number.">
        <textarea
          rows={3}
          maxLength={500}
          className={`${inputClass} h-auto py-3`}
          value={form.notes}
          onChange={(e) => set({ notes: e.target.value })}
        />
      </Field>

      <ErrorNote text={error} />

      <div className="flex gap-3">
        <button type="button" className={`${btnQuiet} flex-1`} onClick={props.onCancel}>
          Cancel
        </button>
        <button type="submit" className={`${btnDark} flex-1`} disabled={busy}>
          {salon ? 'Save' : 'Add salon'}
        </button>
      </div>
    </form>
  );
}

function People(props: { data: AdminOverview; me: string; onChanged: () => Promise<void> }) {
  const [email, setEmail] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  // The email whose admin role is about to be removed, awaiting a second tap.
  const [confirming, setConfirming] = useState<string | null>(null);

  async function change(target: string, isAdmin: boolean) {
    if (busy) return;
    setBusy(true);
    setError(null);
    try {
      await setAdmin(target, isAdmin);
      setEmail('');
      await props.onChanged();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
    setConfirming(null);
    setBusy(false);
  }

  return (
    <div className="space-y-4">
      <form
        className={`${card} space-y-3 p-5`}
        onSubmit={(e) => {
          e.preventDefault();
          void change(email.trim(), true);
        }}
      >
        <Field label="Make someone an admin" hint="Works even before they have signed in. Admins can add salons and other admins.">
          <input
            type="email"
            required
            autoComplete="off"
            className={inputClass}
            placeholder="name@example.com"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
          />
        </Field>
        <button type="submit" className={btnDark} disabled={busy}>
          <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          Make admin
        </button>
      </form>

      <ErrorNote text={error} />

      <ul className={`${card} divide-y divide-line`}>
        {props.data.pendingAdmins.map((pending) => (
          <li key={pending} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="min-w-0">
              <span className="block truncate font-semibold">{pending}</span>
              <span className="text-sm text-muted">Admin, has not signed in yet</span>
            </span>
            <button type="button" className={`${btnQuiet} min-h-11 text-sm`} disabled={busy} onClick={() => void change(pending, false)}>
              Remove
            </button>
          </li>
        ))}
        {props.data.people.map((person) => (
          <li key={person.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
            <span className="min-w-0">
              <span className="flex items-center gap-2">
                <span className="truncate font-semibold">{person.email}</span>
                {person.isAdmin && (
                  <span className="shrink-0 rounded-full bg-brass-soft px-2.5 py-0.5 text-xs font-semibold text-brass">Admin</span>
                )}
                {person.email === props.me.toLowerCase() && <span className="shrink-0 text-xs text-faint">You</span>}
              </span>
              <span className="text-sm text-muted">Last signed in: {shortDay(person.lastSignInAt)}</span>
            </span>
            {!person.isAdmin ? (
              <button type="button" className={`${btnSecondary} min-h-11 text-sm`} disabled={busy} onClick={() => void change(person.email, true)}>
                Make admin
              </button>
            ) : confirming === person.email ? (
              <span className="flex gap-2">
                <button type="button" className={`${btnQuiet} min-h-11 text-sm`} onClick={() => setConfirming(null)}>
                  Keep
                </button>
                <button type="button" className="inline-flex min-h-11 items-center rounded-2xl bg-danger px-4 text-sm font-semibold text-white" disabled={busy} onClick={() => void change(person.email, false)}>
                  Remove admin
                </button>
              </span>
            ) : (
              <button type="button" className={`${btnQuiet} min-h-11 text-sm`} onClick={() => setConfirming(person.email)}>
                Remove admin
              </button>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
