import { useState } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { Banknote, QrCode, Share2, Users } from 'lucide-react';
import { db, type Salon } from '../db';
import { currentLang, localName } from '../i18n';
import { businessDate, monthStart, shiftDate, toLocalDate } from '../lib/businessDate';
import { formatRupees } from '../lib/money';
import { buildReport, type Report } from '../lib/reports';
import { Avatar, Field, Hero, Notice, Screen, SectionTitle, TopBar, btnSecondary, card, inputClass, segment, segmentTrack } from '../ui';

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
      // The owner's own work earns no commission, so it has no place in what staff are sent.
      ...report.byStaff
        .filter((row) => !row.isOwner)
        .map(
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
    <Screen>
      <TopBar title={t('reports.title')} backLabel={t('common.back')} onBack={onBack} />

      <div className={`${segmentTrack} mb-3 grid-cols-2`} role="radiogroup" aria-label={t('reports.title')}>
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
            className={segment(preset === name)}
          >
            {t(`reports.${name}`)}
          </button>
        ))}
      </div>

      {preset === 'custom' && (
        <div className="mb-3 grid grid-cols-2 gap-2">
          {(['from', 'to'] as const).map((end) => (
            <Field key={end} label={t(`reports.${end}`)}>
              <input
                type="date"
                className={`${inputClass} px-3 text-base`}
                value={custom[end]}
                max={today}
                onChange={(e) => setCustom({ ...custom, [end]: e.target.value })}
              />
            </Field>
          ))}
        </div>
      )}

      {valid && <p className="mb-4 px-1 text-sm text-muted">{rangeLabel}</p>}

      {report && (
        <>
          <div className="mb-7">
            <Hero
              label={t('owner.total')}
              amount={formatRupees(report.totalPaise)}
              amountTestId="report-total"
              stats={[
                {
                  label: t('common.cash'),
                  value: formatRupees(report.cashPaise),
                  icon: <Banknote aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
                },
                {
                  label: t('common.upi'),
                  value: formatRupees(report.upiPaise),
                  icon: <QrCode aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
                },
                {
                  label: t('owner.customers'),
                  value: String(report.customers),
                  icon: <Users aria-hidden="true" className="h-3.5 w-3.5 text-brass-bright" />,
                },
              ]}
            />
          </div>

          <section className="mb-7">
            <SectionTitle>{t('reports.byStaff')}</SectionTitle>
            <ul className="space-y-3">
              {report.byStaff.map((row) => (
                <li key={row.staffId} className={`${card} p-4`} data-testid="report-staff">
                  <div className="flex items-center gap-3">
                    <Avatar name={row.name} />
                    <p className="min-w-0 flex-1 truncate text-lg font-semibold">{row.name}</p>
                    {row.isOwner && (
                      <p className="rounded-full bg-brand-soft px-2.5 py-1 text-xs font-semibold text-brand">
                        {t('counter.owner')}
                      </p>
                    )}
                    <p className="rounded-full bg-ink/6 px-2.5 py-1 text-xs font-semibold text-muted">
                      {t('reports.customersCount', { count: row.customers })}
                    </p>
                  </div>
                  <dl className={`mt-3 grid gap-2 ${row.isOwner ? '' : 'grid-cols-2'}`}>
                    <div className="rounded-2xl bg-canvas px-3 py-2.5">
                      <dt className="text-xs font-medium text-muted">{t('reports.billed')}</dt>
                      <dd className="text-xl font-semibold tabular-nums">{formatRupees(row.billedPaise)}</dd>
                    </div>
                    {!row.isOwner && (
                      <div className="rounded-2xl bg-brass-soft px-3 py-2.5">
                        <dt className="text-xs font-medium text-brass">{t('owner.commission')}</dt>
                        <dd className="text-xl font-semibold tabular-nums">{formatRupees(row.commissionPaise)}</dd>
                      </div>
                    )}
                  </dl>
                  {row.salaryPaise > 0 && (
                    <p className="mt-2 px-1 text-sm text-muted">
                      {t('reports.salary')}: {formatRupees(row.salaryPaise)}
                    </p>
                  )}
                </li>
              ))}
            </ul>
            <button type="button" className={`${btnSecondary} mt-3 w-full`} onClick={() => void share()}>
              <Share2 aria-hidden="true" className="h-4 w-4" />
              {t('reports.share')}
            </button>
            {shared && (
              <div className="mt-2">
                <Notice tone="ok" role="status">
                  {t('reports.shared')}
                </Notice>
              </div>
            )}
          </section>

          <section className="mb-7">
            <SectionTitle>{t('reports.byDay')}</SectionTitle>
            {/* One series, so no legend: each row names its day and carries its value. */}
            <ul className={`${card} space-y-2.5 p-4`}>
              {report.byDay.map((day) => (
                <li
                  key={day.date}
                  className="grid grid-cols-[5.5rem_1fr_4.5rem] items-center gap-2"
                  aria-label={t('reports.dayLabel', {
                    date: shortDate(day.date),
                    amount: formatRupees(day.totalPaise),
                  })}
                >
                  <span className="text-sm text-muted">{shortDate(day.date)}</span>
                  <span className="h-2.5 overflow-hidden rounded-full bg-ink/6" aria-hidden="true">
                    <span
                      className="block h-full rounded-full bg-linear-to-r from-brand to-brass-bright"
                      style={{ width: `${(day.totalPaise / maxDay) * 100}%` }}
                    />
                  </span>
                  <span
                    className={`text-right text-sm font-semibold tabular-nums ${day.totalPaise === 0 ? 'text-faint' : ''}`}
                  >
                    {formatRupees(day.totalPaise)}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          {report.byService.length > 0 && (
            <section className="mb-2">
              <SectionTitle>{t('reports.byService')}</SectionTitle>
              <ul className={`${card} divide-y divide-line/70 px-4`}>
                {report.byService.map((service) => (
                  <li key={service.serviceId} className="flex items-center gap-3 py-3">
                    <span className="min-w-0 flex-1 truncate font-semibold">{localName(service)}</span>
                    <span className="text-sm text-muted">{t('reports.times', { count: service.count })}</span>
                    <span className="w-20 text-right font-semibold tabular-nums">{formatRupees(service.totalPaise)}</span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </Screen>
  );
}
