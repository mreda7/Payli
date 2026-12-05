import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { LoginContainer } from '@/components/auth/login-container';
import { safeRedirect } from '@/lib/redirect';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.login');
  return { title: t('metadataTitle') };
}

// Explicit type rather than Next's generated `PageProps`: lint runs without `next typegen` in CI.
interface LoginPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function LoginPage({ searchParams }: LoginPageProps) {
  const { next } = await searchParams;
  return <LoginContainer redirectTo={safeRedirect(next)} />;
}
