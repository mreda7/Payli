import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { SignUpContainer } from '@/components/auth/sign-up-container';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('auth.signUp');
  return { title: t('metadataTitle') };
}

export default function SignUpPage() {
  return <SignUpContainer />;
}
