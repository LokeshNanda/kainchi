import type { ReactNode } from 'react';
import { Banknote, ChevronLeft, CircleAlert, CircleCheck, QrCode, Scissors, TriangleAlert } from 'lucide-react';
import type { PaymentMode } from './db';

/** Shared look of the app: page frame, bars, cards, buttons, form controls. */

export const card = 'rounded-3xl bg-surface shadow-card ring-1 ring-ink/5';

const buttonBase =
  'inline-flex items-center justify-center gap-2 rounded-2xl font-semibold transition duration-150 active:scale-[0.98] disabled:opacity-50 disabled:active:scale-100';
export const btnPrimary = `${buttonBase} min-h-14 w-full bg-brand px-5 text-lg text-white shadow-lift active:bg-brand-deep`;
export const btnDark = `${buttonBase} min-h-12 bg-ink px-5 text-white active:bg-ink/85`;
export const btnSecondary = `${buttonBase} min-h-12 bg-surface px-5 text-brand ring-1 ring-brand/30 active:bg-brand-soft`;
export const btnDanger = `${buttonBase} min-h-12 bg-danger px-5 text-white active:bg-danger/90`;
export const btnQuiet = `${buttonBase} min-h-12 bg-surface px-5 text-ink ring-1 ring-line active:bg-canvas`;

export const inputClass =
  'w-full rounded-2xl bg-surface px-4 py-3.5 text-lg text-ink outline-none ring-1 ring-line transition placeholder:text-faint focus:ring-2 focus:ring-brand disabled:bg-canvas disabled:text-faint';

/** A pill-shaped choice. Used for radios, tabs and toggled services. */
export const chip = (on: boolean) =>
  `rounded-2xl px-4 py-3 text-left font-semibold transition duration-150 active:scale-[0.98] ${
    on ? 'bg-brand text-white shadow-lift' : 'bg-surface text-ink ring-1 ring-line'
  }`;

/** A track holding segments, where the chosen one lifts off the track. */
export const segmentTrack = 'grid gap-1 rounded-2xl bg-ink/6 p-1';
export const segment = (on: boolean) =>
  `min-h-11 rounded-xl px-2 text-sm font-semibold transition duration-150 ${
    on ? 'bg-surface text-brand shadow-card' : 'text-muted'
  }`;

export function Screen({ children, className = '' }: { children: ReactNode; className?: string }) {
  return (
    <div
      className={`mx-auto flex min-h-full max-w-md animate-rise flex-col px-5 pb-[max(1.5rem,env(safe-area-inset-bottom))] pt-[max(1rem,env(safe-area-inset-top))] ${className}`}
    >
      {children}
    </div>
  );
}

export function BackButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      aria-label={label}
      onClick={onClick}
      className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full bg-surface text-ink shadow-card ring-1 ring-ink/5 transition active:bg-canvas"
    >
      <ChevronLeft aria-hidden="true" className="h-6 w-6" />
    </button>
  );
}

export function TopBar(props: { title: string; backLabel: string; onBack: () => void; right?: ReactNode }) {
  return (
    <header className="mb-5 flex items-center gap-3">
      <BackButton label={props.backLabel} onClick={props.onBack} />
      <h1 className="min-w-0 flex-1 truncate text-xl font-semibold tracking-tight">{props.title}</h1>
      {props.right}
    </header>
  );
}

export function BrandMark({ className = 'h-11 w-11' }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-2xl bg-linear-to-br from-brand to-brand-deep text-brass-bright shadow-lift ${className}`}
    >
      <Scissors className="h-1/2 w-1/2" />
    </span>
  );
}

const AVATAR_TONES = [
  'from-emerald-600 to-teal-800',
  'from-indigo-500 to-violet-800',
  'from-amber-500 to-orange-700',
  'from-rose-500 to-pink-800',
  'from-sky-500 to-blue-800',
  'from-fuchsia-500 to-purple-800',
  'from-cyan-500 to-teal-800',
  'from-lime-600 to-green-800',
];

/** A person's initial on a colour picked from their name, so it is the same on every screen. */
export function Avatar({ name, className = 'h-11 w-11 text-lg' }: { name: string; className?: string }) {
  let hash = 0;
  for (const ch of name) hash = (hash * 33 + ch.codePointAt(0)!) % 1009;
  return (
    <span
      aria-hidden="true"
      className={`flex shrink-0 items-center justify-center rounded-full bg-linear-to-br font-semibold text-white ring-2 ring-white ${
        AVATAR_TONES[hash % AVATAR_TONES.length]
      } ${className}`}
    >
      {name.trim().charAt(0).toUpperCase()}
    </span>
  );
}

export function SectionTitle({ children }: { children: ReactNode }) {
  return <h2 className="mb-2.5 px-1 text-sm font-semibold uppercase tracking-wider text-muted">{children}</h2>;
}

/** Round badge telling cash from UPI by icon and colour. */
export function ModeIcon({ mode, muted = false }: { mode: PaymentMode; muted?: boolean }) {
  const Icon = mode === 'cash' ? Banknote : QrCode;
  const tone = muted ? 'bg-ink/6 text-faint' : mode === 'cash' ? 'bg-cash-soft text-cash' : 'bg-upi-soft text-upi';
  return (
    <span aria-hidden="true" className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-full ${tone}`}>
      <Icon className="h-5 w-5" />
    </span>
  );
}

interface HeroStat {
  label: string;
  value: string;
  testId?: string;
  icon?: ReactNode;
}

/** The headline money card: one big figure and up to three supporting ones. */
export function Hero(props: { label: string; amount: string; amountTestId?: string; stats: HeroStat[] }) {
  return (
    <section className="relative overflow-hidden rounded-[28px] bg-linear-to-br from-brand to-brand-deep p-4 pt-5 text-white shadow-lift">
      <span
        aria-hidden="true"
        className="pointer-events-none absolute -right-12 -top-20 h-52 w-52 rounded-full bg-brass-bright/25 blur-3xl"
      />
      <p className="relative px-1 text-sm font-medium text-white/75">{props.label}</p>
      <p className="relative mt-1 px-1 text-5xl font-semibold tracking-tight tabular-nums" data-testid={props.amountTestId}>
        {props.amount}
      </p>
      <dl className="relative mt-5 grid grid-cols-3 gap-2">
        {props.stats.map((stat) => (
          <div key={stat.label} className="rounded-2xl bg-white/10 px-2.5 py-2.5 ring-1 ring-white/10">
            <dt className="flex items-center gap-1 text-[11px] font-medium text-white/75 [&>svg]:shrink-0">
              {stat.icon}
              <span className="truncate">{stat.label}</span>
            </dt>
            <dd className="mt-0.5 truncate text-lg font-semibold tabular-nums" data-testid={stat.testId}>
              {stat.value}
            </dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

export function Field({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  return (
    <label className="block">
      <span className="mb-1.5 block px-1 text-sm font-semibold text-ink">{label}</span>
      {children}
      {hint && <span className="mt-1.5 block px-1 text-sm text-muted">{hint}</span>}
    </label>
  );
}

/** An on/off switch. A real checkbox underneath, so labels and keyboards work. */
export function Toggle({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center justify-between gap-4 rounded-2xl bg-surface p-4 ring-1 ring-line">
      <span className="font-medium">{label}</span>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span
        aria-hidden="true"
        className="relative h-7 w-12 shrink-0 rounded-full bg-ink/15 transition duration-200 after:absolute after:left-0.5 after:top-0.5 after:h-6 after:w-6 after:rounded-full after:bg-white after:shadow after:transition-transform after:duration-200 peer-checked:bg-brand peer-checked:after:translate-x-5 peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
      />
    </label>
  );
}

const NOTICE_TONES = {
  error: { box: 'bg-danger-soft text-danger', Icon: CircleAlert },
  warn: { box: 'bg-warn-soft text-warn', Icon: TriangleAlert },
  ok: { box: 'bg-cash-soft text-cash', Icon: CircleCheck },
};

export function Notice(props: {
  tone: keyof typeof NOTICE_TONES;
  role?: 'alert' | 'status';
  testId?: string;
  children: ReactNode;
}) {
  const { box, Icon } = NOTICE_TONES[props.tone];
  return (
    <div className={`flex items-center gap-3 rounded-2xl px-4 py-3 font-semibold ${box}`}>
      <Icon aria-hidden="true" className="h-5 w-5 shrink-0" />
      <p role={props.role} data-testid={props.testId} className="min-w-0 flex-1">
        {props.children}
      </p>
    </div>
  );
}

export function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <Notice tone="error" role="alert">
      {text}
    </Notice>
  );
}

export function EmptyState({ icon, text }: { icon: ReactNode; text: string }) {
  return (
    <div className="flex flex-col items-center gap-3 py-10 text-center text-muted">
      <span aria-hidden="true" className="flex h-14 w-14 items-center justify-center rounded-full bg-ink/6">
        {icon}
      </span>
      <p>{text}</p>
    </div>
  );
}
