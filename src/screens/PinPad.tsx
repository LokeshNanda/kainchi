import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Delete, LockKeyhole } from 'lucide-react';
import { Avatar, BackButton, Screen } from '../ui';

interface Props {
  title: string;
  subtitle: string;
  /** Shows this person's avatar above the title. Without it a lock is shown. */
  avatarName?: string;
  /** Called with the 4 digits. Resolve true to accept the PIN. */
  verify: (pin: string) => Promise<boolean>;
  onSuccess: () => void;
  onBack: () => void;
}

const keyClass =
  'flex h-18 w-18 items-center justify-center justify-self-center rounded-full bg-surface text-3xl font-medium shadow-card ring-1 ring-ink/5 transition duration-100 active:scale-95 active:bg-brand-soft';

export default function PinPad({ title, subtitle, avatarName, verify, onSuccess, onBack }: Props) {
  const { t } = useTranslation();
  const [pin, setPin] = useState('');
  const [wrong, setWrong] = useState(false);
  const [checking, setChecking] = useState(false);

  async function press(digit: string) {
    if (checking || pin.length >= 4) return;
    const next = pin + digit;
    setPin(next);
    setWrong(false);
    if (next.length < 4) return;

    setChecking(true);
    const ok = await verify(next);
    setChecking(false);
    if (ok) {
      onSuccess();
    } else {
      setPin('');
      setWrong(true);
    }
  }

  return (
    <Screen>
      <div>
        <BackButton label={t('common.back')} onClick={onBack} />
      </div>
      <div className="flex flex-1 flex-col items-center justify-center gap-6 py-6">
        {avatarName ? (
          <Avatar name={avatarName} className="h-20 w-20 text-4xl shadow-card" />
        ) : (
          <span
            aria-hidden="true"
            className="flex h-20 w-20 items-center justify-center rounded-full bg-linear-to-br from-brand to-brand-deep text-brass-bright shadow-lift"
          >
            <LockKeyhole className="h-9 w-9" />
          </span>
        )}
        <div className="text-center">
          <p className="text-2xl font-semibold tracking-tight">{title}</p>
          <p className="text-muted">{subtitle}</p>
        </div>
        <div className={`flex gap-4 ${wrong ? 'animate-shake' : ''}`} aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-4 w-4 rounded-full transition duration-150 ${
                i < pin.length ? 'scale-110 bg-brand' : wrong ? 'bg-danger/30' : 'bg-ink/15'
              }`}
            />
          ))}
        </div>
        <p role="alert" className="h-6 font-medium text-danger">
          {wrong ? t('pin.wrong') : ''}
        </p>
        <div className="grid w-full max-w-72 grid-cols-3 gap-y-4">
          {['1', '2', '3', '4', '5', '6', '7', '8', '9'].map((d) => (
            <button key={d} type="button" className={keyClass} onClick={() => void press(d)}>
              {d}
            </button>
          ))}
          <span />
          <button type="button" className={keyClass} onClick={() => void press('0')}>
            0
          </button>
          <button
            type="button"
            className={`${keyClass} bg-transparent text-muted shadow-none ring-0`}
            aria-label={t('pin.erase')}
            onClick={() => setPin((p) => p.slice(0, -1))}
          >
            <Delete aria-hidden="true" className="h-7 w-7" />
          </button>
        </div>
      </div>
    </Screen>
  );
}
