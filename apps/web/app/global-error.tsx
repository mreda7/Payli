'use client';

import * as Sentry from '@sentry/nextjs';
import { NextIntlClientProvider, useTranslations } from 'next-intl';
import { useEffect } from 'react';

import { Button } from '@/components/ui/button';
import { defaultLocale } from '@/i18n/config';
import messages from '@/messages/fr.json';

import './globals.css';

/**
 * Last-resort error page: replaces the root layout when rendering fails. It reports the
 * error to Sentry, since React render errors are caught by Next and never reach the SDK.
 * It renders outside the root layout, so it sets up html, body and translations itself.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    Sentry.captureException(error);
  }, [error]);

  return (
    <html lang={defaultLocale}>
      <body>
        <NextIntlClientProvider locale={defaultLocale} messages={messages}>
          <ErrorScreen retry={retry} />
        </NextIntlClientProvider>
      </body>
    </html>
  );
}

function ErrorScreen({ retry }: { retry: () => void }) {
  const t = useTranslations('globalError');
  return (
    <main className="flex min-h-screen flex-col items-center justify-center gap-4 p-6 text-center">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <p className="text-muted-foreground">{t('description')}</p>
      <Button onClick={retry}>{t('retry')}</Button>
    </main>
  );
}
