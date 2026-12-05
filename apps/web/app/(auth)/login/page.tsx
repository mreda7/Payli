import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { LoginContainer } from '@/components/auth/login-container';
import { safeRedirect } from '@/lib/redirect';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.login');
  return { title: t('metadataTitle') };
}

export default async function LoginPage({ searchParams }: PageProps<'/login'>) {
  const { next } = await searchParams;
  return <LoginContainer redirectTo={safeRedirect(next)} />;
}
