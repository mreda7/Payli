import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { verifyEmail } from '@/app/(auth)/actions';
import { VerifyEmailContainer } from '@/components/auth/verify-email-container';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.verifyEmail');
  return { title: t('metadataTitle') };
}

// Explicit type rather than Next's generated `PageProps`: lint runs without `next typegen` in CI.
interface VerifyEmailPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

/**
 * Landing page of the link sent by email (`/verify-email?token=…`). The token is checked on the
 * server; verifying twice still answers "verified", so a mail client opening the link first is
 * harmless.
 */
export default async function VerifyEmailPage({ searchParams }: VerifyEmailPageProps) {
  const { token } = await searchParams;
  const status = typeof token === 'string' && token ? await verifyEmail(token) : 'invalid';
  return <VerifyEmailContainer status={status} />;
}
