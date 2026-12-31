import type { ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Ban, CalendarX, Languages, RefreshCw, ShieldCheck, UserX } from 'lucide-react';
import { currentLang, setLang } from '../i18n';
import { toLocalDate } from '../lib/businessDate';
import type { License } from '../lib/license';
import { signOut, syncNow, type SyncStatus } from '../lib/sync';
import { BrandMark, Screen, btnQuiet, btnSecondary } from '../ui';
import SignIn from './SignIn';

/** Screens shown before the app proper: sign in, and the reasons a salon cannot be used. */

function LanguageButton() {
  const lang = currentLang();
  return (
    <button
      type="button"
      className="flex min-h-11 items-center gap-2 self-end rounded-full bg-surface px-4 text-sm font-semibold shadow-card ring-1 ring-ink/5"
      onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
    >
      <Languages aria-hidden="true" className="h-4 w-4 text-brand" />
      {lang === 'en' ? 'हिन्दी' : 'English'}
    </button>
  );
}

function Stopped(props: { icon: ReactNode; title: string; hint: string; children?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <Screen>
      <LanguageButton />
      <div className="flex flex-1 flex-col items-center justify-center gap-4 py-8 text-center">
        <span
          aria-hidden="true"
          className="flex h-20 w-20 items-center justify-center rounded-full bg-brass-soft text-brass"
        >
          {props.icon}
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{props.title}</h1>
        <p className="max-w-72 text-muted">{props.hint}</p>
      </div>
      <div className="space-y-2">
        {props.children}
        <button type="button" className={`${btnSecondary} w-full`} onClick={() => void syncNow()}>
          <RefreshCw aria-hidden="true" className="h-4 w-4" />
          {t('access.checkAgain')}
        </button>
        <button type="button" className={`${btnQuiet} w-full`} onClick={() => void signOut()}>
          {t('access.signOut')}
        </button>
      </div>
    </Screen>
  );
}

export function Welcome() {
  const { t } = useTranslation();
  return (
    <Screen>
      <LanguageButton />
      <div className="flex flex-1 flex-col justify-center gap-6 py-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <BrandMark className="h-20 w-20" />
          <h1 className="text-3xl font-semibold tracking-tight">{t('access.welcome')}</h1>
          <p className="max-w-72 text-muted">{t('access.welcomeHint')}</p>
        </div>
        <SignIn />
      </div>
    </Screen>
  );
}

/** Signed in, waiting to hear whether this account has a salon. */
export function Checking({ sync }: { sync: SyncStatus }) {
  const { t } = useTranslation();
  const failed = sync.ready && sync.state === 'error';
  return (
    <Screen>
      <div className="flex flex-1 flex-col items-center justify-center gap-5 text-center">
        <BrandMark className="h-16 w-16" />
        <p className="max-w-72 text-lg text-muted" role="status">
          {failed ? t('access.offline') : t('access.checking')}
        </p>
        {failed && (
          <>
            <button type="button" className={btnSecondary} onClick={() => void syncNow()}>
              <RefreshCw aria-hidden="true" className="h-4 w-4" />
              {t('access.retry')}
            </button>
            <button type="button" className="min-h-11 font-semibold text-brand" onClick={() => void signOut()}>
              {t('access.signOut')}
            </button>
          </>
        )}
      </div>
    </Screen>
  );
}

/** No admin has set this email up for a salon. */
export function NotRegistered({ sync }: { sync: SyncStatus }) {
  const { t } = useTranslation();
  return (
    <Stopped
      icon={<UserX className="h-9 w-9" />}
      title={t('access.notRegistered')}
      hint={t('access.notRegisteredHint', { email: sync.email ?? sync.account?.email ?? '' })}
    >
      {sync.account?.isAdmin && (
        <a href={`${import.meta.env.BASE_URL}admin`} className={`${btnSecondary} w-full`}>
          <ShieldCheck aria-hidden="true" className="h-4 w-4" />
          {t('access.admin')}
        </a>
      )}
    </Stopped>
  );
}

/** The licence is suspended, or ended more than the grace days ago. Nothing is deleted. */
export function Locked({ license }: { license: License }) {
  const { t } = useTranslation();
  if (license.suspended) {
    return <Stopped icon={<Ban className="h-9 w-9" />} title={t('access.suspended')} hint={t('access.suspendedHint')} />;
  }
  return (
    <Stopped
      icon={<CalendarX className="h-9 w-9" />}
      title={t('access.expired')}
      hint={t('access.expiredHint', {
        date: license.validUntil ? toLocalDate(license.validUntil).toLocaleDateString() : '',
      })}
    />
  );
}
