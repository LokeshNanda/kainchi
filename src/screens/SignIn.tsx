import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Mail } from 'lucide-react';
import { sendSignInLink, verifySignInCode } from '../lib/sync';
import { ErrorNote, Field, Notice, btnPrimary, inputClass } from '../ui';

/**
 * Owner sign-in by email. The email carries a link and a code: the link
 * signs in whichever browser opens it, and the code works when the email is
 * read on another device or the app is installed to the home screen.
 */
export default function SignIn() {
  const { t } = useTranslation();
  const [email, setEmail] = useState('');
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function run(work: () => Promise<string | null>, onOk?: () => void) {
    if (busy) return;
    setBusy(true);
    setError(null);
    const problem = await work().catch((err: unknown) => (err instanceof Error ? err.message : String(err)));
    setBusy(false);
    if (problem) setError(problem);
    else onOk?.();
  }

  if (sentTo) {
    return (
      <form
        className="space-y-4"
        onSubmit={(e) => {
          e.preventDefault();
          if (!code.trim()) return setError(t('online.errCode'));
          void run(() => verifySignInCode(sentTo, code));
        }}
      >
        <Notice tone="ok" role="status">
          {t('online.sent', { email: sentTo })}
        </Notice>
        <Field label={t('online.code')}>
          <input
            className={`${inputClass} text-2xl font-semibold tracking-[0.3em]`}
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={10}
            value={code}
            onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          />
        </Field>
        <ErrorNote text={error} />
        <button type="submit" disabled={busy} className={btnPrimary}>
          {t('online.verify')}
        </button>
        <button
          type="button"
          className="flex min-h-11 w-full items-center justify-center font-semibold text-brand"
          onClick={() => {
            setSentTo(null);
            setCode('');
            setError(null);
          }}
        >
          {t('online.otherEmail')}
        </button>
      </form>
    );
  }

  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        const address = email.trim();
        if (!/^\S+@\S+\.\S+$/.test(address)) return setError(t('online.errEmail'));
        void run(
          () => sendSignInLink(address),
          () => setSentTo(address),
        );
      }}
    >
      <Field label={t('online.email')}>
        <input
          className={inputClass}
          type="email"
          inputMode="email"
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
        />
      </Field>
      <ErrorNote text={error} />
      <button type="submit" disabled={busy} className={btnPrimary}>
        <Mail aria-hidden="true" className="h-5 w-5 text-brass-bright" />
        {t('online.send')}
      </button>
    </form>
  );
}
