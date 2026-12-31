import { useState } from 'react';
import { useTranslation } from 'react-i18next';

interface Props {
  title: string;
  subtitle: string;
  /** Called with the 4 digits. Resolve true to accept the PIN. */
  verify: (pin: string) => Promise<boolean>;
  onSuccess: () => void;
  onBack: () => void;
}

const keyClass = 'h-18 rounded-2xl bg-white text-3xl font-semibold shadow-sm active:bg-stone-200';

export default function PinPad({ title, subtitle, verify, onSuccess, onBack }: Props) {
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
    <div className="mx-auto flex min-h-full max-w-md flex-col p-5">
      <button type="button" className="self-start py-2 text-lg font-semibold text-teal-800" onClick={onBack}>
        ‹ {t('common.back')}
      </button>
      <div className="flex flex-1 flex-col items-center justify-center gap-6">
        <div className="text-center">
          <p className="text-2xl font-bold">{title}</p>
          <p className="text-lg text-stone-600">{subtitle}</p>
        </div>
        <div className="flex gap-4" aria-hidden="true">
          {[0, 1, 2, 3].map((i) => (
            <span
              key={i}
              className={`h-5 w-5 rounded-full border-2 border-teal-700 ${i < pin.length ? 'bg-teal-700' : ''}`}
            />
          ))}
        </div>
        <p role="alert" className="h-6 font-medium text-red-700">
          {wrong ? t('pin.wrong') : ''}
        </p>
        <div className="grid w-full max-w-xs grid-cols-3 gap-3">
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
            className={keyClass}
            aria-label={t('pin.erase')}
            onClick={() => setPin((p) => p.slice(0, -1))}
          >
            ⌫
          </button>
        </div>
      </div>
    </div>
  );
}
