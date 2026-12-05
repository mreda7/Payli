import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { OnboardingContainer } from '@/components/onboarding/onboarding-container';
import { unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('onboarding');
  return { title: t('metadataTitle') };
}

export default async function OnboardingPage() {
  const api = await createSessionApiClient();
  // The server-side draft: the onboarding resumes where it was left, on any device.
  const [company, draft] = await Promise.all([
    api.company.$get().then(unwrap),
    api.company['onboarding-draft'].$get().then(unwrap),
  ]);
  // A complete company has nothing left to fill in here.
  if (company.onboardingComplete) redirect('/');
  return <OnboardingContainer initialDraft={draft} />;
}
