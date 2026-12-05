import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { OnboardingContainer } from '@/components/onboarding/onboarding-container';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('onboarding');
  return { title: t('metadataTitle') };
}

export default function OnboardingPage() {
  return <OnboardingContainer />;
}
