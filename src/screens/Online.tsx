import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CloudCheck, CloudOff, CloudUpload, Copy, LogOut, RefreshCw, Share2, ShieldCheck } from 'lucide-react';
import type { Salon } from '../db';
import { toLocalDate } from '../lib/businessDate';
import { customerLink, signOut, syncNow, useSyncStatus } from '../lib/sync';
import { Notice, SectionTitle, btnQuiet, btnSecondary, card } from '../ui';
import QrCode from './QrCode';
import SignIn from './SignIn';

/** The owner's account: sign-in, backup state, and the link customers scan. */
export default function Online({ salon }: { salon: Salon }) {
  const { t } = useTranslation();
  const status = useSyncStatus();
  const [copied, setCopied] = useState(false);

  if (!status.available) {
    return <Notice tone="warn">{t('online.unavailable')}</Notice>;
  }
  if (!status.email) {
    return (
      <div className="space-y-5">
        <p className="px-1 text-muted">{t('online.intro')}</p>
        <SignIn />
      </div>
    );
  }

  const license = status.account?.license;
  const link = salon.publicSlug ? customerLink(salon.publicSlug) : null;
  const StateIcon = status.state === 'error' ? CloudOff : status.pending > 0 ? CloudUpload : CloudCheck;
  const stateText =
    status.state === 'error'
      ? t('online.failed')
      : status.state === 'syncing'
        ? t('online.syncing')
        : status.pending > 0
          ? t('online.pending', { count: status.pending })
          : t('online.synced');

  return (
    <div className="space-y-6">
      <section className={`${card} p-4`}>
        <p className="text-sm text-muted">{t('online.signedInAs')}</p>
        <p className="truncate text-lg font-semibold">{status.email}</p>
        {license && (
          <p className="mt-1 text-sm text-muted">
            {t('access.plan')}: {license.plan === 'paid' ? t('access.planPaid') : t('access.planTrial')} ·{' '}
            {license.validUntil
              ? t('access.validUntil', { date: toLocalDate(license.validUntil).toLocaleDateString() })
              : t('access.noEndDate')}
          </p>
        )}
        <div className="mt-3 flex items-start gap-3 rounded-2xl bg-canvas p-3">
          <StateIcon
            aria-hidden="true"
            className={`mt-0.5 h-5 w-5 shrink-0 ${status.state === 'error' ? 'text-danger' : 'text-brand'}`}
          />
          <div className="min-w-0 flex-1">
            <p className="font-semibold" role="status">
              {stateText}
            </p>
            {status.lastSyncedAt && (
              <p className="text-sm text-muted">
                {t('online.lastSynced', {
                  time: new Date(status.lastSyncedAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' }),
                })}
              </p>
            )}
            {status.state === 'error' && status.error && (
              <p className="mt-1 break-words text-sm text-danger">{status.error}</p>
            )}
          </div>
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            className={`${btnSecondary} px-3 text-[15px]`}
            disabled={status.state === 'syncing'}
            onClick={() => void syncNow()}
          >
            <RefreshCw aria-hidden="true" className={`h-4 w-4 ${status.state === 'syncing' ? 'animate-spin' : ''}`} />
            {t('online.syncNow')}
          </button>
          <button type="button" className={`${btnQuiet} px-3 text-[15px]`} onClick={() => void signOut()}>
            <LogOut aria-hidden="true" className="h-4 w-4" />
            {t('online.signOut')}
          </button>
        </div>
      </section>

      {status.account?.isAdmin && (
        <a
          href={`${import.meta.env.BASE_URL}admin`}
          className={`${card} flex items-center gap-3 p-4 font-semibold text-brand`}
        >
          <ShieldCheck aria-hidden="true" className="h-5 w-5" />
          {t('access.admin')}
        </a>
      )}

      {link && (
        <section>
          <SectionTitle>{t('online.linkTitle')}</SectionTitle>
          <div className={`${card} p-5`}>
            <QrCode value={link} className="mx-auto h-56 w-56" />
            <p className="mt-3 break-all text-center text-sm font-medium text-brand">{link}</p>
            <p className="mt-3 text-sm text-muted">{t('online.linkHint')}</p>
            <div className="mt-4 grid grid-cols-2 gap-2">
              <button
                type="button"
                className={`${btnSecondary} px-3 text-[15px]`}
                onClick={async () => {
                  await navigator.clipboard.writeText(link);
                  setCopied(true);
                }}
              >
                <Copy aria-hidden="true" className="h-4 w-4" />
                {t('online.copy')}
              </button>
              {typeof navigator.share === 'function' && (
                <button
                  type="button"
                  className={`${btnQuiet} px-3 text-[15px]`}
                  onClick={() => void navigator.share({ title: salon.name, url: link }).catch(() => undefined)}
                >
                  <Share2 aria-hidden="true" className="h-4 w-4" />
                  {t('online.share')}
                </button>
              )}
            </div>
            {copied && (
              <div className="mt-3">
                <Notice tone="ok" role="status">
                  {t('online.copied')}
                </Notice>
              </div>
            )}
          </div>
        </section>
      )}
    </div>
  );
}
