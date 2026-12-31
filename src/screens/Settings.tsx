import { useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { useTranslation } from 'react-i18next';
import { ChevronRight, Plus } from 'lucide-react';
import { db, type CommissionType, type Salon, type Service, type Staff } from '../db';
import { localName } from '../i18n';
import { commissionInputText, parseCommissionInput } from '../lib/commission';
import { formatRupees, parseRupees } from '../lib/money';
import { hashPin, isValidPin, newSalt } from '../lib/pin';
import { DEFAULT_SERVICE_MINUTES, MIN_LEARN_SAMPLES } from '../lib/queue';
import { ownerStaffRow } from '../lib/staff';
import Online from './Online';
import { Avatar, ErrorNote, Field, Notice, Screen, Toggle, TopBar, btnPrimary, card, chip, inputClass, segment, segmentTrack } from '../ui';

interface Props {
  salon: Salon;
  onBack: () => void;
}

type Tab = 'services' | 'staff' | 'salon' | 'online';

const rowClass = `${card} flex w-full items-center gap-3 p-4 text-left transition duration-150 active:scale-[0.98] active:bg-brand-soft`;

export default function Settings({ salon, onBack }: Props) {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>('services');
  const [editService, setEditService] = useState<Service | 'new' | null>(null);
  // 'owner' adds the owner's own row, for an owner who also serves customers.
  const [editStaff, setEditStaff] = useState<Staff | 'new' | 'owner' | null>(null);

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
        staff={typeof editStaff === 'string' ? null : editStaff}
        asOwner={editStaff === 'owner'}
        nextSortOrder={staff?.length ?? 0}
        onDone={() => setEditStaff(null)}
      />
    );
  }

  return (
    <Page title={t('owner.settings')} onBack={onBack}>
      <div className={`${segmentTrack} mb-5 grid-cols-4`} role="tablist">
        {(['services', 'staff', 'salon', 'online'] as const).map((name) => (
          <button
            key={name}
            type="button"
            role="tab"
            aria-selected={tab === name}
            onClick={() => setTab(name)}
            className={segment(tab === name)}
          >
            {name === 'online' ? t('online.tab') : t(`settings.${name}`)}
          </button>
        ))}
      </div>

      {tab === 'services' && (
        <>
          <ul className="space-y-2.5">
            {services?.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setEditService(s)}
                  className={rowClass}
                >
                  <span className={`min-w-0 flex-1 truncate text-lg font-semibold ${s.active ? '' : 'text-faint'}`}>
                    {localName(s)}
                  </span>
                  {!s.active && (
                    <span className="rounded-full bg-ink/6 px-2.5 py-1 text-xs font-semibold text-muted">
                      {t('settings.hidden')}
                    </span>
                  )}
                  <span className="text-lg font-semibold tabular-nums text-brand">{formatRupees(s.pricePaise)}</span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
                </button>
              </li>
            ))}
          </ul>
          <AddButton label={t('settings.addService')} onClick={() => setEditService('new')} />
        </>
      )}

      {tab === 'staff' && (
        <>
          <ul className="space-y-2.5">
            {staff?.map((s) => (
              <li key={s.id}>
                <button
                  type="button"
                  onClick={() => setEditStaff(s)}
                  className={rowClass}
                >
                  <Avatar name={s.name} className={`h-11 w-11 text-lg ${s.active ? '' : 'opacity-40 grayscale'}`} />
                  <span className={`min-w-0 flex-1 truncate text-lg font-semibold ${s.active ? '' : 'text-faint'}`}>
                    {s.name}
                  </span>
                  <span className="text-sm text-muted">
                    {!s.active
                      ? t('settings.notWorking')
                      : s.isOwner
                        ? t('counter.owner')
                        : commissionSummary(t, s.commissionType, s.commissionValue)}
                  </span>
                  <ChevronRight aria-hidden="true" className="h-5 w-5 text-faint" />
                </button>
              </li>
            ))}
          </ul>
          <AddButton label={t('settings.addStaff')} onClick={() => setEditStaff('new')} />
          {staff && !staff.some((s) => s.isOwner) && (
            <AddButton label={t('settings.addOwner')} onClick={() => setEditStaff('owner')} />
          )}
        </>
      )}

      {tab === 'salon' && <SalonForm salon={salon} />}
      {tab === 'online' && <Online salon={salon} />}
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
    <Screen>
      <TopBar title={title} backLabel={t('common.back')} onBack={onBack} />
      {children}
    </Screen>
  );
}

function AddButton({ label, onClick }: { label: string; onClick: () => void }) {
  return (
    <button
      type="button"
      className="mt-3 flex min-h-14 w-full items-center justify-center gap-2 rounded-2xl border-2 border-dashed border-brand/30 font-semibold text-brand transition active:bg-brand-soft"
      onClick={onClick}
    >
      <Plus aria-hidden="true" className="h-5 w-5" />
      {label}
    </button>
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
  const [minutes, setMinutes] = useState(service?.durationMinutes ? String(service.durationMinutes) : '');
  const [error, setError] = useState<string | null>(null);
  const [fixed, setFixed] = useState(service?.fixedDuration ?? false);
  const learned = (service?.learnedSamples ?? 0) >= MIN_LEARN_SAMPLES && service?.learnedMinutes;

  async function save() {
    const pricePaise = parseRupees(price);
    if (!name.trim()) return setError(t('settings.errName'));
    if (pricePaise === null) return setError(t('settings.errPrice'));
    const commissionValue = type === 'inherit' ? null : parseCommissionInput(type, value);
    if (type !== 'inherit' && commissionValue === null) return setError(t('settings.errCommission'));
    const durationMinutes = minutes === '' ? undefined : Number(minutes);
    if (durationMinutes !== undefined && (durationMinutes < 1 || durationMinutes > 240)) {
      return setError(t('settings.errDuration'));
    }
    if (fixed && durationMinutes === undefined) return setError(t('settings.errFixedDuration'));

    const fields = {
      durationMinutes,
      fixedDuration: fixed,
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
        <Field
          label={t('settings.duration')}
          hint={
            learned
              ? t(fixed ? 'settings.durationLearnedUnused' : 'settings.durationLearned', {
                  minutes: learned,
                  count: service?.learnedSamples,
                })
              : t('settings.durationHint')
          }
        >
          <input
            className={inputClass}
            inputMode="numeric"
            maxLength={3}
            value={minutes}
            onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <Toggle label={t('settings.fixDuration')} checked={fixed} onChange={setFixed} />
        <CommissionFields type={type} value={value} allowInherit onType={setType} onValue={setValue} />
        <Toggle label={t('settings.showOnEntry')} checked={active} onChange={setActive} />
        <ErrorNote text={error} />
        <button type="button" className={btnPrimary} onClick={() => void save()}>
          {t('settings.save')}
        </button>
      </div>
    </Page>
  );
}

function StaffForm(props: {
  salon: Salon;
  staff: Staff | null;
  /** The new row is the owner's own. */
  asOwner?: boolean;
  nextSortOrder: number;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const { staff, salon } = props;
  // The owner's row has a name and an on/off switch. No commission, salary or PIN of its own.
  const isOwner = staff ? staff.isOwner === true : props.asOwner === true;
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
    if (isOwner) {
      if (staff) await db.staff.update(staff.id, { name: name.trim(), active });
      else await db.staff.add(ownerStaffRow(salon.id, name.trim(), props.nextSortOrder, new Date().toISOString()));
      return props.onDone();
    }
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
    <Page title={staff ? staff.name : isOwner ? t('settings.addOwner') : t('settings.addStaff')} onBack={props.onDone}>
      <div className="space-y-4">
        <Field
          label={isOwner ? t('setup.ownerName') : t('setup.staffName')}
          hint={isOwner ? t('setup.ownerWorksHint') : undefined}
        >
          <input className={inputClass} value={name} onChange={(e) => setName(e.target.value)} />
        </Field>
        {!isOwner && (
          <>
            <CommissionFields type={type} value={value} allowInherit={false} onType={setType} onValue={setValue} />
            <Field label={t('settings.salary')}>
              <input
                className={inputClass}
                inputMode="decimal"
                value={salary}
                onChange={(e) => setSalary(e.target.value)}
              />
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
          </>
        )}
        {staff && (
          <Toggle
            label={isOwner ? t('setup.ownerWorks') : t('settings.working')}
            checked={active}
            onChange={setActive}
          />
        )}
        <ErrorNote text={error} />
        <button type="button" className={btnPrimary} onClick={() => void save()}>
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
  const [minutes, setMinutes] = useState(String(salon.avgServiceMinutes ?? DEFAULT_SERVICE_MINUTES));
  const [showPrices, setShowPrices] = useState(salon.showPricesOnLink ?? false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  async function save() {
    setSaved(false);
    if (!name.trim()) return setError(t('setup.errSalonName'));
    if (ownerPin !== '' && !isValidPin(ownerPin)) return setError(t('setup.errOwnerPin'));
    const avgServiceMinutes = Number(minutes);
    if (!/^\d+$/.test(minutes.trim()) || avgServiceMinutes < 1 || avgServiceMinutes > 180) {
      return setError(t('settings.errServiceMinutes'));
    }
    setError(null);
    const pinFields = ownerPin === '' ? null : await newPinFields(ownerPin);
    await db.salon.update(salon.id, {
      name: name.trim(),
      entryMode,
      allowPriceOverride: allowOverride,
      avgServiceMinutes,
      showPricesOnLink: showPrices,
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
        <p className="px-1 text-sm font-semibold">{t('settings.entryMode')}</p>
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
              className={`${chip(entryMode === mode)} flex min-h-14 items-center justify-center px-3 text-center text-sm leading-tight`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
      <Toggle label={t('setup.allowOverride')} checked={allowOverride} onChange={setAllowOverride} />
      <Field label={t('settings.cutoff')}>
        <input className={inputClass} type="time" value={cutoff} onChange={(e) => setCutoff(e.target.value)} />
      </Field>
      <Field label={t('settings.serviceMinutes')}>
        <input
          className={inputClass}
          inputMode="numeric"
          maxLength={3}
          value={minutes}
          onChange={(e) => setMinutes(e.target.value.replace(/\D/g, ''))}
        />
      </Field>
      <Toggle label={t('settings.showPrices')} checked={showPrices} onChange={setShowPrices} />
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
        <Notice tone="ok" role="status">
          {t('settings.saved')}
        </Notice>
      )}
      <button type="button" className={btnPrimary} onClick={() => void save()}>
        {t('settings.save')}
      </button>
    </div>
  );
}
