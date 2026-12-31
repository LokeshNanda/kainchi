import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Check, Plus, UserPlus, X } from 'lucide-react';
import { db, type CommissionType, type Lang, type Salon, type Service, type Staff } from '../db';
import { currentLang, setLang } from '../i18n';
import { parseCommissionInput } from '../lib/commission';
import { parseRupees } from '../lib/money';
import { hashPin, isValidPin, newSalt } from '../lib/pin';
import { PRESET_SERVICES } from '../lib/presets';
import { useSyncStatus } from '../lib/sync';
import SignIn from './SignIn';
import { Avatar, BrandMark, ErrorNote, Field, Notice, Screen, Toggle, TopBar, btnDark, btnPrimary, btnQuiet, card, chip, inputClass } from '../ui';

interface DraftService {
  key: string;
  name: string;
  nameHi: string;
  price: string;
  on: boolean;
  custom: boolean;
}

interface DraftStaff {
  key: string;
  name: string;
  pin: string;
}

export default function Setup() {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  // An owner who already has a salon signs in and it arrives by sync, replacing this screen.
  const [restoring, setRestoring] = useState(false);
  const sync = useSyncStatus();

  const [salonName, setSalonName] = useState('');
  const [lang, setLangState] = useState<Lang>(currentLang());
  const [ownerPin, setOwnerPin] = useState('');
  const [services, setServices] = useState<DraftService[]>(() =>
    PRESET_SERVICES.map((p) => ({
      key: crypto.randomUUID(),
      name: p.name,
      nameHi: p.nameHi,
      price: String(p.priceRupees),
      on: true,
      custom: false,
    })),
  );
  const [allowOverride, setAllowOverride] = useState(false);
  const [payType, setPayType] = useState<CommissionType>('percent');
  const [payValue, setPayValue] = useState('');
  const [staff, setStaff] = useState<DraftStaff[]>([]);
  const [staffName, setStaffName] = useState('');
  const [staffPin, setStaffPin] = useState('');

  const chosenServices = services.filter((s) => s.on);

  function pickLang(next: Lang) {
    setLangState(next);
    setLang(next);
  }

  function patchService(key: string, patch: Partial<DraftService>) {
    setServices((list) => list.map((s) => (s.key === key ? { ...s, ...patch } : s)));
  }

  function validate(current: number): string | null {
    if (current === 1 && !salonName.trim()) return t('setup.errSalonName');
    if (current === 1 && !isValidPin(ownerPin)) return t('setup.errOwnerPin');
    if (current === 2) {
      const ok =
        chosenServices.length > 0 && chosenServices.every((s) => s.name.trim() && parseRupees(s.price) !== null);
      if (!ok) return t('setup.errServices');
    }
    if (current === 3 && parseCommissionInput(payType, payValue) === null) {
      return payType === 'percent' ? t('setup.errPercent') : t('setup.errFixed');
    }
    if (current === 4 && staff.length === 0) return t('setup.errNoStaff');
    return null;
  }

  function next() {
    const problem = validate(step);
    setError(problem);
    if (!problem) setStep(step + 1);
  }

  function addStaff() {
    if (!staffName.trim()) return setError(t('setup.errStaffName'));
    if (!isValidPin(staffPin)) return setError(t('setup.errPin'));
    setStaff((list) => [...list, { key: crypto.randomUUID(), name: staffName.trim(), pin: staffPin }]);
    setStaffName('');
    setStaffPin('');
    setError(null);
  }

  async function finish() {
    const problem = validate(4);
    setError(problem);
    if (problem || saving) return;
    setSaving(true);

    const now = new Date().toISOString();
    const commissionValue = parseCommissionInput(payType, payValue) ?? 0;
    const ownerPinSalt = newSalt();
    const ownerPinHash = await hashPin(ownerPin, ownerPinSalt);
    const salon: Salon = {
      id: crypto.randomUUID(),
      name: salonName.trim(),
      language: lang,
      dayCutoffTime: '04:00',
      entryMode: 'staff',
      allowPriceOverride: allowOverride,
      defaultCommissionType: payType,
      defaultCommissionValue: commissionValue,
      ownerPinSalt,
      ownerPinHash,
      createdAt: now,
    };
    const serviceRows: Service[] = chosenServices.map((s, i) => ({
      id: crypto.randomUUID(),
      salonId: salon.id,
      name: s.name.trim(),
      nameHi: s.nameHi,
      pricePaise: parseRupees(s.price) ?? 0,
      sortOrder: i,
      active: true,
      commissionTypeOverride: null,
      commissionValueOverride: null,
    }));
    // Hash PINs before opening the transaction: IndexedDB transactions do not
    // survive awaiting other async work such as crypto.subtle.
    const staffRows: Staff[] = await Promise.all(
      staff.map(async (s, i) => {
        const pinSalt = newSalt();
        return {
          id: crypto.randomUUID(),
          salonId: salon.id,
          name: s.name,
          pinSalt,
          pinHash: await hashPin(s.pin, pinSalt),
          commissionType: payType,
          commissionValue,
          salaryPaise: 0,
          sortOrder: i,
          active: true,
          createdAt: now,
        };
      }),
    );

    await db.transaction('rw', db.salon, db.services, db.staff, async () => {
      await db.services.bulkAdd(serviceRows);
      await db.staff.bulkAdd(staffRows);
      await db.salon.add(salon);
    });
  }

  if (restoring) {
    // Signed in and a sync has finished, yet this screen is still showing: the account has no salon.
    const nothingFound = sync.email !== null && sync.state === 'idle' && sync.lastSyncedAt !== null;
    return (
      <Screen>
        <TopBar title={t('online.restoreTitle')} backLabel={t('common.back')} onBack={() => setRestoring(false)} />
        {sync.email === null ? (
          <SignIn />
        ) : nothingFound ? (
          <Notice tone="warn" role="status">
            {t('online.noSalon')}
          </Notice>
        ) : sync.state === 'error' ? (
          <ErrorNote text={sync.error} />
        ) : (
          <p className="px-1 text-muted" role="status">
            {t('online.restoring')}
          </p>
        )}
      </Screen>
    );
  }

  return (
    <Screen>
      <header className="mb-6">
        <div className="mb-5 flex items-center gap-3">
          <BrandMark />
          <div className="min-w-0 flex-1">
            <h1 className="text-xl font-semibold leading-tight tracking-tight">{t('setup.title')}</h1>
            <p className="text-sm font-medium text-muted">{t('setup.step', { n: step })}</p>
          </div>
        </div>
        <div className="grid grid-cols-4 gap-1.5" aria-hidden="true">
          {[1, 2, 3, 4].map((n) => (
            <span
              key={n}
              className={`h-1.5 rounded-full transition-colors duration-300 ${n <= step ? 'bg-brand' : 'bg-ink/10'}`}
            />
          ))}
        </div>
      </header>

      <main className="flex-1 space-y-5">
        {step === 1 && (
          <>
            <Field label={t('setup.salonName')}>
              <input
                className={inputClass}
                value={salonName}
                onChange={(e) => setSalonName(e.target.value)}
                placeholder={t('setup.salonNamePh')}
                autoFocus
              />
            </Field>
            <div>
              <p className="mb-1.5 px-1 text-sm font-semibold">{t('setup.language')}</p>
              <div className="grid grid-cols-2 gap-3">
                {(['en', 'hi'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={lang === code}
                    onClick={() => pickLang(code)}
                    className={`${chip(lang === code)} min-h-14 text-center text-lg`}
                  >
                    {code === 'en' ? 'English' : 'हिन्दी'}
                  </button>
                ))}
              </div>
            </div>
            <Field label={t('setup.ownerPin')} hint={t('setup.ownerPinHint')}>
              <input
                className={`${inputClass} text-2xl font-semibold tracking-[0.5em]`}
                inputMode="numeric"
                maxLength={4}
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
              />
            </Field>
            {sync.available && (
              <button
                type="button"
                className="flex min-h-11 w-full items-center justify-center text-sm font-semibold text-brand"
                onClick={() => setRestoring(true)}
              >
                {t('online.haveSalon')}
              </button>
            )}
          </>
        )}

        {step === 2 && (
          <>
            <div className="px-1">
              <h2 className="text-lg font-semibold">{t('setup.servicesTitle')}</h2>
              <p className="text-muted">{t('setup.servicesHint')}</p>
            </div>
            <ul className={`${card} divide-y divide-line/70 px-4`}>
              {services.map((s) => (
                <li key={s.key} className="flex items-center gap-3 py-2.5">
                  <label className="flex h-11 w-8 shrink-0 cursor-pointer items-center">
                    <input
                      type="checkbox"
                      className="peer sr-only"
                      checked={s.on}
                      onChange={(e) => patchService(s.key, { on: e.target.checked })}
                      aria-label={s.name || t('setup.serviceName')}
                    />
                    <span
                      aria-hidden="true"
                      className="flex h-7 w-7 items-center justify-center rounded-full text-transparent ring-1 ring-ink/25 transition peer-checked:bg-brand peer-checked:text-white peer-checked:ring-brand peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-brand"
                    >
                      <Check className="h-4 w-4" strokeWidth={3} />
                    </span>
                  </label>
                  {s.custom ? (
                    <input
                      className={`${inputClass} min-w-0 flex-1 py-2.5 text-base`}
                      value={s.name}
                      onChange={(e) => patchService(s.key, { name: e.target.value })}
                      placeholder={t('setup.serviceName')}
                      aria-label={t('setup.serviceName')}
                    />
                  ) : (
                    <span className={`min-w-0 flex-1 font-medium ${s.on ? '' : 'text-faint line-through'}`}>
                      {lang === 'hi' ? s.nameHi : s.name}
                    </span>
                  )}
                  <span className="relative w-24 shrink-0">
                    <span
                      aria-hidden="true"
                      className={`pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 ${s.on ? 'text-muted' : 'text-faint'}`}
                    >
                      ₹
                    </span>
                    <input
                      className={`${inputClass} py-2.5 pl-7 pr-3 text-right text-base font-semibold tabular-nums`}
                      inputMode="decimal"
                      value={s.price}
                      disabled={!s.on}
                      onChange={(e) => patchService(s.key, { price: e.target.value })}
                      aria-label={t('setup.priceOf', { name: s.name })}
                    />
                  </span>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/30 font-semibold text-brand transition active:bg-brand-soft"
              onClick={() =>
                setServices((list) => [
                  ...list,
                  { key: crypto.randomUUID(), name: '', nameHi: '', price: '', on: true, custom: true },
                ])
              }
            >
              <Plus aria-hidden="true" className="h-5 w-5" />
              {t('setup.addService')}
            </button>
            <Toggle label={t('setup.allowOverride')} checked={allowOverride} onChange={setAllowOverride} />
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="px-1 text-lg font-semibold">{t('setup.payTitle')}</h2>
            <div className="space-y-3" role="radiogroup" aria-label={t('setup.payTitle')}>
              {(
                [
                  ['percent', t('setup.payPercent'), t('setup.payPercentHint')],
                  ['fixed_per_service', t('setup.payFixed'), t('setup.payFixedHint')],
                  ['none', t('setup.payNone'), t('setup.payNoneHint')],
                ] as const
              ).map(([type, title, hint]) => {
                const on = payType === type;
                return (
                  <button
                    key={type}
                    type="button"
                    role="radio"
                    aria-checked={on}
                    onClick={() => {
                      setPayType(type);
                      setPayValue('');
                      setError(null);
                    }}
                    className={`flex w-full items-center gap-4 rounded-3xl bg-surface p-4 text-left transition duration-150 active:scale-[0.98] ${
                      on ? 'shadow-card ring-2 ring-brand' : 'ring-1 ring-line'
                    }`}
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block text-lg font-semibold">{title}</span>
                      <span className="block text-muted">{hint}</span>
                    </span>
                    <span
                      aria-hidden="true"
                      className={`flex h-7 w-7 shrink-0 items-center justify-center rounded-full transition ${
                        on ? 'bg-brand text-white' : 'ring-1 ring-ink/25'
                      }`}
                    >
                      {on && <Check className="h-4 w-4" strokeWidth={3} />}
                    </span>
                  </button>
                );
              })}
            </div>
            {payType !== 'none' && (
              <Field label={payType === 'percent' ? t('setup.percentLabel') : t('setup.fixedLabel')}>
                <input
                  className={`${inputClass} text-2xl font-semibold tabular-nums`}
                  inputMode="decimal"
                  value={payValue}
                  onChange={(e) => setPayValue(e.target.value)}
                  placeholder={payType === 'percent' ? '40' : '30'}
                />
              </Field>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <div className="px-1">
              <h2 className="text-lg font-semibold">{t('setup.staffTitle')}</h2>
              <p className="text-muted">{t('setup.staffHint')}</p>
            </div>
            {staff.length > 0 && (
              <ul className={`${card} divide-y divide-line/70 px-4`}>
                {staff.map((s) => (
                  <li key={s.key} className="flex items-center gap-3 py-2.5">
                    <Avatar name={s.name} />
                    <span className="min-w-0 flex-1 truncate text-lg font-semibold">{s.name}</span>
                    <button
                      type="button"
                      className="flex h-11 w-11 items-center justify-center rounded-full text-muted transition active:bg-danger-soft active:text-danger"
                      aria-label={t('setup.remove', { name: s.name })}
                      onClick={() => setStaff((list) => list.filter((x) => x.key !== s.key))}
                    >
                      <X aria-hidden="true" className="h-5 w-5" />
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-3 rounded-3xl bg-ink/5 p-4">
              <Field label={t('setup.staffName')}>
                <input className={inputClass} value={staffName} onChange={(e) => setStaffName(e.target.value)} />
              </Field>
              <Field label={t('setup.pin')}>
                <input
                  className={`${inputClass} text-2xl font-semibold tracking-[0.5em]`}
                  inputMode="numeric"
                  maxLength={4}
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                />
              </Field>
              <button type="button" className={`${btnDark} w-full`} onClick={addStaff}>
                <UserPlus aria-hidden="true" className="h-5 w-5 text-brass-bright" />
                {t('setup.addStaff')}
              </button>
            </div>
          </>
        )}

        <ErrorNote text={error} />
      </main>

      <footer className="mt-6 flex gap-3">
        {step > 1 && (
          <button
            type="button"
            className={`${btnQuiet} min-h-14 text-lg`}
            onClick={() => {
              setError(null);
              setStep(step - 1);
            }}
          >
            {t('common.back')}
          </button>
        )}
        {step < 4 ? (
          <button type="button" className={`${btnPrimary} flex-1`} onClick={next}>
            {t('common.next')}
          </button>
        ) : (
          <button type="button" className={`${btnPrimary} flex-1`} disabled={saving} onClick={() => void finish()}>
            {t('setup.finish')}
          </button>
        )}
      </footer>
    </Screen>
  );
}
