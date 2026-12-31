import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { db, type CommissionType, type Lang, type Salon, type Service, type Staff } from '../db';
import { currentLang, setLang } from '../i18n';
import { parseRupees } from '../lib/money';
import { hashPin, isValidPin, newSalt } from '../lib/pin';
import { PRESET_SERVICES } from '../lib/presets';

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

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20';

/** Returns the commission value in storage units, or null if the typed text is not valid. */
function parseCommission(type: CommissionType, text: string): number | null {
  if (type === 'none') return 0;
  if (type === 'percent') {
    if (!/^\d+(\.\d{1,2})?$/.test(text.trim())) return null;
    const percent = parseFloat(text);
    return percent > 0 && percent <= 100 ? Math.round(percent * 100) : null;
  }
  const paise = parseRupees(text);
  return paise !== null && paise > 0 ? paise : null;
}

export default function Setup() {
  const { t } = useTranslation();
  const [step, setStep] = useState(1);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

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
    if (current === 3 && parseCommission(payType, payValue) === null) {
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
    const commissionValue = parseCommission(payType, payValue) ?? 0;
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

  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-5">
      <header className="mb-5">
        <p className="text-sm font-medium text-teal-700">{t('setup.step', { n: step })}</p>
        <h1 className="text-2xl font-bold">{t('setup.title')}</h1>
      </header>

      <main className="flex-1 space-y-5">
        {step === 1 && (
          <>
            <label className="block space-y-2">
              <span className="font-medium">{t('setup.salonName')}</span>
              <input
                className={inputClass}
                value={salonName}
                onChange={(e) => setSalonName(e.target.value)}
                placeholder={t('setup.salonNamePh')}
                autoFocus
              />
            </label>
            <div className="space-y-2">
              <p className="font-medium">{t('setup.language')}</p>
              <div className="grid grid-cols-2 gap-3">
                {(['en', 'hi'] as const).map((code) => (
                  <button
                    key={code}
                    type="button"
                    aria-pressed={lang === code}
                    onClick={() => pickLang(code)}
                    className={`rounded-xl border-2 py-3 text-lg font-semibold ${
                      lang === code ? 'border-teal-700 bg-teal-50 text-teal-800' : 'border-stone-300 bg-white'
                    }`}
                  >
                    {code === 'en' ? 'English' : 'हिन्दी'}
                  </button>
                ))}
              </div>
            </div>
            <label className="block space-y-2">
              <span className="font-medium">{t('setup.ownerPin')}</span>
              <input
                className={inputClass}
                inputMode="numeric"
                maxLength={4}
                value={ownerPin}
                onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
              />
              <span className="block text-stone-600">{t('setup.ownerPinHint')}</span>
            </label>
          </>
        )}

        {step === 2 && (
          <>
            <div>
              <h2 className="text-lg font-semibold">{t('setup.servicesTitle')}</h2>
              <p className="text-stone-600">{t('setup.servicesHint')}</p>
            </div>
            <ul className="space-y-2">
              {services.map((s) => (
                <li key={s.key} className="flex items-center gap-3">
                  <input
                    type="checkbox"
                    className="h-6 w-6 shrink-0 accent-teal-700"
                    checked={s.on}
                    onChange={(e) => patchService(s.key, { on: e.target.checked })}
                    aria-label={s.name || t('setup.serviceName')}
                  />
                  {s.custom ? (
                    <input
                      className={`${inputClass} min-w-0 flex-1 py-2`}
                      value={s.name}
                      onChange={(e) => patchService(s.key, { name: e.target.value })}
                      placeholder={t('setup.serviceName')}
                      aria-label={t('setup.serviceName')}
                    />
                  ) : (
                    <span className={`min-w-0 flex-1 text-lg ${s.on ? '' : 'text-stone-400 line-through'}`}>
                      {lang === 'hi' ? s.nameHi : s.name}
                    </span>
                  )}
                  <input
                    className={`${inputClass} w-24 shrink-0 py-2 text-right`}
                    inputMode="decimal"
                    value={s.price}
                    disabled={!s.on}
                    onChange={(e) => patchService(s.key, { price: e.target.value })}
                    aria-label={t('setup.priceOf', { name: s.name })}
                  />
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="w-full rounded-xl border-2 border-dashed border-stone-300 py-3 font-semibold text-teal-800"
              onClick={() =>
                setServices((list) => [
                  ...list,
                  { key: crypto.randomUUID(), name: '', nameHi: '', price: '', on: true, custom: true },
                ])
              }
            >
              + {t('setup.addService')}
            </button>
            <label className="flex items-start gap-3">
              <input
                type="checkbox"
                className="mt-1 h-6 w-6 shrink-0 accent-teal-700"
                checked={allowOverride}
                onChange={(e) => setAllowOverride(e.target.checked)}
              />
              <span>{t('setup.allowOverride')}</span>
            </label>
          </>
        )}

        {step === 3 && (
          <>
            <h2 className="text-lg font-semibold">{t('setup.payTitle')}</h2>
            <div className="space-y-3" role="radiogroup" aria-label={t('setup.payTitle')}>
              {(
                [
                  ['percent', t('setup.payPercent'), t('setup.payPercentHint')],
                  ['fixed_per_service', t('setup.payFixed'), t('setup.payFixedHint')],
                  ['none', t('setup.payNone'), t('setup.payNoneHint')],
                ] as const
              ).map(([type, title, hint]) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={payType === type}
                  onClick={() => {
                    setPayType(type);
                    setPayValue('');
                    setError(null);
                  }}
                  className={`block w-full rounded-xl border-2 p-4 text-left ${
                    payType === type ? 'border-teal-700 bg-teal-50' : 'border-stone-300 bg-white'
                  }`}
                >
                  <span className="block text-lg font-semibold">{title}</span>
                  <span className="block text-stone-600">{hint}</span>
                </button>
              ))}
            </div>
            {payType !== 'none' && (
              <label className="block space-y-2">
                <span className="font-medium">
                  {payType === 'percent' ? t('setup.percentLabel') : t('setup.fixedLabel')}
                </span>
                <input
                  className={inputClass}
                  inputMode="decimal"
                  value={payValue}
                  onChange={(e) => setPayValue(e.target.value)}
                  placeholder={payType === 'percent' ? '40' : '30'}
                />
              </label>
            )}
          </>
        )}

        {step === 4 && (
          <>
            <div>
              <h2 className="text-lg font-semibold">{t('setup.staffTitle')}</h2>
              <p className="text-stone-600">{t('setup.staffHint')}</p>
            </div>
            {staff.length > 0 && (
              <ul className="space-y-2">
                {staff.map((s) => (
                  <li key={s.key} className="flex items-center justify-between rounded-xl bg-white px-4 py-3 shadow-sm">
                    <span className="text-lg font-medium">{s.name}</span>
                    <button
                      type="button"
                      className="px-2 text-2xl leading-none text-stone-500"
                      aria-label={t('setup.remove', { name: s.name })}
                      onClick={() => setStaff((list) => list.filter((x) => x.key !== s.key))}
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-100 p-4">
              <label className="block space-y-1">
                <span className="font-medium">{t('setup.staffName')}</span>
                <input className={inputClass} value={staffName} onChange={(e) => setStaffName(e.target.value)} />
              </label>
              <label className="block space-y-1">
                <span className="font-medium">{t('setup.pin')}</span>
                <input
                  className={inputClass}
                  inputMode="numeric"
                  maxLength={4}
                  value={staffPin}
                  onChange={(e) => setStaffPin(e.target.value.replace(/\D/g, ''))}
                />
              </label>
              <button
                type="button"
                className="w-full rounded-xl bg-stone-800 py-3 text-lg font-semibold text-white"
                onClick={addStaff}
              >
                {t('setup.addStaff')}
              </button>
            </div>
          </>
        )}

        {error && (
          <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800">
            {error}
          </p>
        )}
      </main>

      <footer className="mt-6 flex gap-3">
        {step > 1 && (
          <button
            type="button"
            className="rounded-xl border-2 border-stone-300 bg-white px-5 py-4 text-lg font-semibold"
            onClick={() => {
              setError(null);
              setStep(step - 1);
            }}
          >
            {t('common.back')}
          </button>
        )}
        {step < 4 ? (
          <button
            type="button"
            className="flex-1 rounded-xl bg-teal-700 py-4 text-lg font-semibold text-white"
            onClick={next}
          >
            {t('common.next')}
          </button>
        ) : (
          <button
            type="button"
            className="flex-1 rounded-xl bg-teal-700 py-4 text-lg font-semibold text-white disabled:opacity-60"
            disabled={saving}
            onClick={() => void finish()}
          >
            {t('setup.finish')}
          </button>
        )}
      </footer>
    </div>
  );
}
