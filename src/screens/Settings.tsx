import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { db, type CommissionType, type Salon, type Service, type Staff } from '../db';
import { localName } from '../i18n';
import { commissionInputText, parseCommissionInput } from '../lib/commission';
import { formatRupees, parseRupees } from '../lib/money';
import { hashPin, isValidPin, newSalt } from '../lib/pin';

interface Props {
  salon: Salon;
  onBack: () => void;
}

type Tab = 'services' | 'staff' | 'salon';

const inputClass =
  'w-full rounded-xl border border-stone-300 bg-white px-4 py-3 text-lg outline-none focus:border-teal-700 focus:ring-2 focus:ring-teal-700/20';
const primaryButton = 'w-full rounded-xl bg-teal-700 py-4 text-lg font-semibold text-white disabled:opacity-60';

export default function Settings({ salon, onBack }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('services');
  const [editService, setEditService] = useState<Service | 'new' | null>(null);
  const [editStaff, setEditStaff] = useState<Staff | 'new' | null>(null);

  const services = useLiveQuery(() => db.services.where('salonId').equals(salon.id).sortBy('sortOrder'), [salon.id]);
  const staff = useLiveQuery(() => db.staff.where('salonId').equals(salon.id).sortBy('sortOrder'), [salon.id]);

  if (editService) {
    return (
      <ServiceForm
        salon={salon}
        service={editService === 'new' ? null : editService}
        nextSortOrder={services?.length ?? 0}
        onDone={() => setEditService(null)}
      />
    );
  }
  if (editStaff) {
    return (
      <StaffForm
        salon={salon}
        staff={editStaff === 'new' ? null : editStaff}
        nextSortOrder={staff?.length ?? 0}
        onDone={() => setEditStaff(null)}
      />
    );
  }

  return (
    <Page title={t('owner.settings')} onBack={onBack}>
      <div className="mb-4 grid grid-cols-3 gap-2" role="tablist">
        {(['services', 'staff', 'salon'] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={`rounded-xl border-2 py-3 font-semibold ${
              tab === name ? 'border-teal-700 bg-teal-700 text-white' : 'border-stone-300 bg-white'
            }`}
          >
            {t(`settings.${name}`)}
          </button>
        ))}
      </div>

      {tab === 'services' && (
        <>
          <ul className="space-y-2">
            {services?.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setEditService(s)}
                  className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left shadow-sm"
                >
                  <span className={`min-w-0 flex-1 truncate text-lg font-semibold ${s.active ? '' : 'text-stone-400'}`}>
                    {localName(s)}
                  </span>
                  {!s.active && <span className="text-sm text-stone-500">{t('settings.hidden')}</span>}
                  <span className="text-lg font-bold">{formatRupees(s.pricePaise)}</span>
                </button>
              </li>
            ))}
          </ul>
          <AddButton label={t('settings.addService')} onClick={() => setEditService('new')} />
        </>
      )}

      {tab === 'staff' && (
        <>
          <ul className="space-y-2">
            {staff?.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setEditStaff(s)}
                  className="flex w-full items-center gap-3 rounded-xl bg-white p-3 text-left shadow-sm"
                >
                  <span className={`min-w-0 flex-1 truncate text-lg font-semibold ${s.active ? '' : 'text-stone-400'}`}>
                    {s.name}
                  </span>
                  <span className="text-sm text-stone-600">
                    {s.active ? commissionSummary(t, s.commissionType, s.commissionValue) : t('settings.notWorking')}
                  </span>
                </button>
              </li>
            ))}
          </ul>
          <AddButton label={t('settings.addStaff')} onClick={() => setEditStaff('new')} />
        </>
      )}

      {tab === 'salon' && <SalonForm salon={salon} />}
    </Page>
  );
}

function commissionSummary(t: (key: string) => string, type: CommissionType, value: number): string {
  if (type === 'percent') return `${value / 100}%`;
  if (type === 'fixed_per_service') return `${formatRupees(value)} / ${t('settings.services').toLowerCase()}`;
  return t('setup.payNone');
}

function Page({ title, onBack, children }: { title: string; onBack: () => void; children: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="mx-auto flex min-h-full max-w-md flex-col p-4">
      <header className="mb-4 flex items-center gap-3">
        <button type="button" className="py-2 text-lg font-semibold text-teal-800" onClick={onBack}>
          ‹ {t('common.back')}
        </button>
        <h1 className="text-xl font-bold">{title}</h1>
      </header>
      {children}
    </div>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="mt-3 w-full rounded-xl border-2 border-dashed border-stone-300 py-3 font-semibold text-teal-800"
      onClick={onClick}
    >
      + {label}
    </button>
  );
}

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="block space-y-1">
      <span className="font-medium">{label}</span>
      {children}
    </label>
  );
}

function Check({ label, checked, onChange }: { label: string; checked: boolean; onChange: (on: boolean) => void }) {
  return (
    <label className="flex items-start gap-3">
      <input
        type="checkbox"
        className="mt-1 h-6 w-6 shrink-0 accent-teal-700"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
      />
      <span>{label}</span>
    </label>
  );
}

function ErrorNote({ text }: { text: string | null }) {
  if (!text) return null;
  return (
    <p role="alert" className="rounded-xl bg-red-50 px-4 py-3 font-medium text-red-800">
      {text}
    </p>
  );
}

type CommissionChoice = CommissionType | 'inherit';

/** Commission type and value inputs. "inherit" is offered only for a service override. */
function CommissionFields(props: {
  type: CommissionChoice;
  value: string;
  allowInherit: boolean;
  onType: (type: CommissionChoice) => void;
  onValue: (value: string) => void;
}) {
  const { t } = useTranslation();
  return (
    <>
      <Field label={t('settings.commission')}>
        <select
          className={inputClass}
          value={props.type}
          onChange={(e) => {
            props.onType(e.target.value as CommissionChoice);
            props.onValue('');
          }}
        >
          {props.allowInherit && <option value="inherit">{t('settings.inherit')}</option>}
          <option value="percent">{t('setup.payPercent')}</option>
          <option value="fixed_per_service">{t('setup.payFixed')}</option>
          <option value="none">{t('setup.payNone')}</option>
        </select>
      </Field>
      {(props.type === 'percent' || props.type === 'fixed_per_service') && (
        <Field label={props.type === 'percent' ? t('setup.percentLabel') : t('setup.fixedLabel')}>
          <input
            className={inputClass}
            inputMode="decimal"
            value={props.value}
            onChange={(e) => props.onValue(e.target.value)}
          />
        </Field>
      )}
    </>
  );
}

function ServiceForm(props: { salon: Salon; service: Service | null; nextSortOrder: number; onDone: () => void }) {
  const { t } = useTranslation();
  const { service } = props;
  const [name, setName] = useState(service?.name ?? '');
  const [nameHi, setNameHi] = useState(service?.nameHi ?? '');
  const [price, setPrice] = useState(service ? String(service.pricePaise / 100) : '');
  const [type, setType] = useState<CommissionChoice>(service?.commissionTypeOverride ?? 'inherit');
  const [value, setValue] = useState(
    service?.commissionTypeOverride
      ? commissionInputText(service.commissionTypeOverride, service.commissionValueOverride ?? 0)
      : '',
  );
  const [active, setActive] = useState(service?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    const pricePaise = parseRupees(price);
    if (!name.trim()) return setError(t('settings.errName'));
    if (pricePaise === null) return setError(t('settings.errPrice'));
    const commissionValue = type === 'inherit' ? null : parseCommissionInput(type, value);
    if (type !== 'inherit' && commissionValue === null) return setError(t('settings.errCommission'));

    const fields = {
      name: name.trim(),
      nameHi: nameHi.trim(),
      pricePaise,
      active,
      commissionTypeOverride: type === 'inherit' ? null : type,
      commissionValueOverride: commissionValue,
    };
    if (service) {
      await db.services.update(service.id, fields);
    } else {
      await db.services.add({
        id: crypto.randomUUID(),
        salonId: props.salon.id,
        sortOrder: props.nextSortOrder,
        ...fields,
      });
    }
    props.onDone();
  }

  return (
    <Page title={service ? service.name : t('settings.addService')} onBack={props.onDone}>
      <div className="space-y-4">
        <Field label={t('setup.serviceName')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <Field label={t('settings.nameHi')}>
          <input className={inputClass} value={nameHi} onChange={(e) => setNameHi(e.target.value)} />
        </Field>
        <Field label={t('setup.price')}>
          <input className={inputClass} inputMode="decimal" value={price} onChange={(e) => setPrice(e.target.value)} />
        </Field>
        <CommissionFields type={type} value={value} allowInherit onType={setType} onValue={setValue} />
        <Check label={t('settings.showOnEntry')} checked={active} onChange={setActive} />
        <ErrorNote text={error} />
        <button type="button" className={primaryButton} onClick={() => void save()}>
          {t('settings.save')}
        </button>
      </div>
    </Page>
  );
}

function StaffForm(props: { salon: Salon; staff: Staff | null; nextSortOrder: number; onDone: () => void }) {
  const { t } = useTranslation();
  const { staff, salon } = props;
  // A new staff member starts on the salon's default commission.
  const startType = staff?.commissionType ?? salon.defaultCommissionType;
  const startValue = staff?.commissionValue ?? salon.defaultCommissionValue;
  const [name, setName] = useState(staff?.name ?? '');
  const [type, setType] = useState<CommissionChoice>(startType);
  const [value, setValue] = useState(commissionInputText(startType, startValue));
  const [salary, setSalary] = useState(staff && staff.salaryPaise > 0 ? String(staff.salaryPaise / 100) : '');
  const [pin, setPin] = useState('');
  const [active, setActive] = useState(staff?.active ?? true);
  const [error, setError] = useState<string | null>(null);

  async function save() {
    if (type === 'inherit') return;
    if (!name.trim()) return setError(t('settings.errName'));
    const commissionValue = parseCommissionInput(type, value);
    if (commissionValue === null) return setError(t('settings.errCommission'));
    const salaryPaise = salary.trim() === '' ? 0 : parseRupees(salary);
    if (salaryPaise === null) return setError(t('settings.errSalary'));
    // A new staff member must get a PIN. An existing one keeps theirs unless a new one is typed.
    if ((!staff || pin !== '') && !isValidPin(pin)) return setError(t('setup.errPin'));

    const fields = { name: name.trim(), commissionType: type, commissionValue, salaryPaise, active };
    const pinFields = pin === '' ? null : await newPinFields(pin);
    if (staff) {
      await db.staff.update(staff.id, { ...fields, ...pinFields });
    } else {
      await db.staff.add({
        id: crypto.randomUUID(),
        salonId: salon.id,
        sortOrder: props.nextSortOrder,
        createdAt: new Date().toISOString(),
        ...fields,
        ...(pinFields as { pinSalt: string; pinHash: string }),
      });
    }
    props.onDone();
  }

  return (
    <Page title={staff ? staff.name : t('settings.addStaff')} onBack={props.onDone}>
      <div className="space-y-4">
        <Field label={t('setup.staffName')}>
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        <CommissionFields type={type} value={value} allowInherit={false} onType={setType} onValue={setValue} />
        <Field label={t('settings.salary')}>
          <input className={inputClass} inputMode="decimal" value={salary} onChange={(e) => setSalary(e.target.value)} />
        </Field>
        <Field label={staff ? t('settings.newPin') : t('setup.pin')}>
          <input
            className={inputClass}
            inputMode="numeric"
            maxLength={4}
            value={pin}
            onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        {staff && <Check label={t('settings.working')} checked={active} onChange={setActive} />}
        <ErrorNote text={error} />
        <button type="button" className={primaryButton} onClick={() => void save()}>
          {t('settings.save')}
        </button>
      </div>
    </Page>
  );
}

async function newPinFields(pin: string): Promise<{ pinSalt: string; pinHash: string }> {
  const pinSalt = newSalt();
  return { pinSalt, pinHash: await hashPin(pin, pinSalt) };
}

function SalonForm({ salon }: { salon: Salon }) {
  const { t } = useTranslation();
  const [name, setName] = useState(salon.name);
  const [entryMode, setEntryMode] = useState(salon.entryMode);
  const [allowOverride, setAllowOverride] = useState(salon.allowPriceOverride);
  const [cutoff, setCutoff] = useState(salon.dayCutoffTime);
  const [ownerPin, setOwnerPin] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaved(false);
    if (!name.trim()) return setError(t('setup.errSalonName'));
    if (ownerPin !== '' && !isValidPin(ownerPin)) return setError(t('setup.errOwnerPin'));
    setError(null);
    const pinFields = ownerPin === '' ? null : await newPinFields(ownerPin);
    await db.salon.update(salon.id, {
      name: name.trim(),
      entryMode,
      allowPriceOverride: allowOverride,
      dayCutoffTime: /^\d{2}:\d{2}$/.test(cutoff) ? cutoff : salon.dayCutoffTime,
      ...(pinFields && { ownerPinSalt: pinFields.pinSalt, ownerPinHash: pinFields.pinHash }),
    });
    setOwnerPin('');
    setSaved(true);
  }

  return (
    <div className="space-y-4">
      <Field label={t('setup.salonName')}>
        <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
      </Field>
      <div className="space-y-2">
        <p className="font-medium">{t('settings.entryMode')}</p>
        <div className="grid grid-cols-2 gap-2" role="radiogroup" aria-label={t('settings.entryMode')}>
          {(
            [
              ['staff', t('settings.modeStaff')],
              ['owner_only', t('settings.modeOwner')],
            ] as const
          ).map(([mode, label]) => (
            <button
              key={mode}
              type="button"
              role="radio"
              aria-checked={entryMode === mode}
              onClick={() => setEntryMode(mode)}
              className={`rounded-xl border-2 px-3 py-3 font-semibold ${
                entryMode === mode ? 'border-teal-700 bg-teal-50 text-teal-800' : 'border-stone-300 bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Check label={t('setup.allowOverride')} checked={allowOverride} onChange={setAllowOverride} />
      <Field label={t('settings.cutoff')}>
        <input className={inputClass} type="time" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
      </Field>
      <Field label={t('settings.newOwnerPin')}>
        <input
          className={inputClass}
          inputMode="numeric"
          maxLength={4}
          value={ownerPin}
          onChange={(e) => setOwnerPin(e.target.value.replace(/\D/g, ''))}
        />
      </Field>
      <ErrorNote text={error} />
      {saved && (
        <p role="status" className="rounded-xl bg-emerald-100 px-4 py-3 font-semibold text-emerald-900">
          {t('settings.saved')}
        </p>
      )}
      <button type="button" className={primaryButton} onClick={() => void save()}>
        {t('settings.save')}
      </button>
    </div>
  );
}
