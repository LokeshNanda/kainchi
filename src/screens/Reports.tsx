import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type Salon } from '../db';
import { currentLang, localName } from '../i18n';
import { businessDate, monthStart, shiftDate, toLocalDate } from '../lib/businessDate';
import { formatRupees } from '../lib/money';
import { buildReport, type Report } from '../lib/reports';

interface Props {
  salon: Salon;
  onBack: () => void;
}

type Preset = 'last7' | 'thisMonth' | 'lastMonth' | 'custom';

/** Longest range the screen will add up, so a mistyped year cannot build a huge day list. */
const MAX_DAYS = 366;

function presetRange(preset: Exclude<Preset, 'custom'>, today: string): { from: string; to: string } {
  if (preset === 'last7') return { from: shiftDate(today, -6), to: today };
  if (preset === 'thisMonth') return { from: monthStart(today), to: today };
  const lastOfPrevious = shiftDate(monthStart(today), -1);
  return { from: monthStart(lastOfPrevious), to: lastOfPrevious };
}

export default function Reports({ salon, onBack }: Props) {
  const { t } = useTranslation();
  const today = businessDate(new Date(), salon.dayCutoffTime);
  const [preset, setPreset] = useState<Preset>('last7');
  const [custom, setCustom] = useState({ from: monthStart(today), to: today });
  const [shared, setShared] = useState(false);

  const range = preset === 'custom' ? custom : presetRange(preset, today);
  const valid =
    /^\d{4}-\d{2}-\d{2}$/.test(range.from) &&
    /^\d{4}-\d{2}-\d{2}$/.test(range.to) &&
    range.from <= range.to &&
    shiftDate(range.from, MAX_DAYS) > range.to;

  const report = useLiveQuery(async (): Promise<Report | null> => {
    if (!valid) return null;
    const [bills, staff] = await Promise.all([
      db.bills.where('businessDate').between(range.from, range.to, true, true).toArray(),
      db.staff.where('salonId').equals(salon.id).toArray(),
    ]);
    return buildReport(bills, staff, range.from, range.to);
  }, [salon.id, range.from, range.to, valid]);

  const locale = currentLang() === 'hi' ? 'hi-IN' : 'en-IN';
  const shortDate = (date: string) =>
    toLocalDate(date).toLocaleDateString(locale, { weekday: 'short', day: 'numeric', month: 'short' });
  const rangeLabel = `${shortDate(range.from)} - ${shortDate(range.to)}`;

  async function share() {
    if (!report) return;
    const lines = [
      salon.name,
      rangeLabel,
      '',
      ...report.byStaff.map(
        (row) =>
          `${row.name}: ${t('reports.customersCount', { count: row.customers })}, ` +
          `${t('reports.billed')} ${formatRupees(row.billedPaise)}, ` +
          `${t('owner.commission')} ${formatRupees(row.commissionPaise)}`,
      ),
    ];
    const text = lines.join('\n');
    // The phone's share sheet (which offers WhatsApp) where it exists, the clipboard otherwise.
    if (typeof navigator.share === 'function') {
      try {
        await navigator.share({ text });
      } catch {
        // The owner closed the share sheet. Nothing to do.
      }
      return;
    }
    await navigator.clipboard.writeText(text);
    setShared(true);
  }

  const maxDay = Math.max(1, ...(report?.byDay.map((d) => d.totalPaise) ?? []));

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onBack}>
          ‹ {t('common.back')}
        </button>
        <h1 className="text-xl font-bold">{t('reports.title')}</h1>
      </header>

      <div className="mb-3 grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('reports.title')}>
        {(['last7', 'thisMonth', 'lastMonth', 'custom'] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="radio"
            aria-checked={preset === name}
            onClick={() => {
              setPreset(name);
              setShared(false);
            }}
            className={`rounded-xl border-2 py-3 font-semibold ${
              preset === name ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white'
            }`}
          >
            {t(`reports.${name}`)}
          </button>
        ))}
      </div>

      {preset === 'custom' && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(['from', 'to'] as const).map((end) => (
            <label key={end} className="block">
              <span className="mb-1 block font-medium">{t(`reports.${end}`)}</span>
              <input
                type="date"
                className="w-full rounded-xl border border-stone-300 bg-white px-3 py-3"
                value={custom[end]}
                max={today}
                onChange={(e) => setCustom({ ...custom, [end]: e.target.value })}
              />
            </label>
          ))}
        </div>
      )}

      {valid && <p className="mb-4 text-stone-600">{rangeLabel}</p>}

      {report && (
        <>
          <section className="mb-6 rounded-2xl bg-teal-700 p-5 text-white">
            <p className="text-teal-100">{t('owner.total')}</p>
            <p className="text-5xl font-bold" data-testid="report-total">
              {formatRupees(report.totalPaise)}
            </p>
            <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
              {(
                [
                  [t('common.cash'), formatRupees(report.cashPaise)],
                  [t('common.upi'), formatRupees(report.upiPaise)],
                  [t('owner.customers'), String(report.customers)],
                ] as const
              ).map(([label, value]) => (
                <div key={label} className="rounded-xl bg-teal-800/60 p-2">
                  <dt className="text-sm text-teal-100">{label}</dt>
                  <dd className="text-xl font-bold">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          <section className="mb-6">
            <h2 className="mb-2 text-lg font-semibold">{t('reports.byStaff')}</h2>
            <ul className="space-y-2">
              {report.byStaff.map((row) => (
                <li key={row.staffId} className="rounded-xl bg-white p-3 shadow-sm" data-testid="report-staff">
                  <div className="flex items-baseline justify-between gap-3">
                    <p className="truncate text-lg font-semibold">{row.name}</p>
                    <p className="text-sm text-stone-600">{t('reports.customersCount', { count: row.customers })}</p>
                  </div>
                  <dl className="mt-1 grid grid-cols-2 gap-2">
                    <div>
                      <dt className="text-sm text-stone-600">{t('reports.billed')}</dt>
                      <dd className="text-lg font-bold">{formatRupees(row.billedPaise)}</dd>
                    </div>
                    <div>
                      <dt className="text-sm text-stone-600">{t('owner.commission')}</dt>
                      <dd className="text-lg font-bold">{formatRupees(row.commissionPaise)}</dd>
                    </div>
                  </dl>
                  {row.salaryPaise > 0 && (
                    <p className="mt-1 text-sm text-stone-600">
                      {t('reports.salary')}: {formatRupees(row.salaryPaise)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-3 w-full rounded-xl border-2 border-teal-700 bg-white py-3 font-semibold text-teal-800"
              onClick={() => void share()}
            >
              {t('reports.share')}
            </button>
            {shared && (
              <p role="status" className="mt-2 rounded-xl bg-emerald-100 px-4 py-3 font-semibold text-emerald-900">
                {t('reports.shared')}
              </p>
            )}
          </section>

          <section className="mb-6">
            <h2 className="mb-2 text-lg font-semibold">{t('reports.byDay')}</h2>
            {/* One series, so no legend: each row names its day and carries its value. */}
            <ul className="space-y-1 rounded-xl bg-white p-3 shadow-sm">
              {report.byDay.map((day) => (
                <li
                  key={day.date}
                  className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2"
                  aria-label={t('reports.dayLabel', {
                    date: shortDate(day.date),
                    amount: formatRupees(day.totalPaise),
                  })}
                >
                  <span className="text-sm text-stone-600">{shortDate(day.date)}</span>
                  <span className="h-3" aria-hidden="true">
                    <span
                      className="block h-3 rounded-r bg-teal-600"
                      style={{ width: `${(day.totalPaise / maxDay) * 100}%` }}
                    />
                  </span>
                  <span className={`text-right font-semibold ${day.totalPaise === 0 ? 'text-stone-400' : ''}`}>
                    {formatRupees(day.totalPaise)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {report.byService.length > 0 && (
            <section className="mb-6">
              <h2 className="mb-2 text-lg font-semibold">{t('reports.byService')}</h2>
              <ul className="divide-y divide-stone-100 rounded-xl bg-white px-3 shadow-sm">
                {report.byService.map((service) => (
                  <li key={service.serviceId} className="flex items-center gap-3 py-2">
                    <span className="min-w-0 flex-1 truncate font-semibold">{localName(service)}</span>
                    <span className="text-sm text-stone-600">{t('reports.times', { count: service.count })}</span>
                    <span className="w-20 text-right font-bold">{formatRupees(service.totalPaise)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
