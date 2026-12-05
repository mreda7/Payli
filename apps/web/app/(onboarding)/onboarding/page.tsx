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
  // A complete company has nothing left to fill in here, whatever the draft endpoint answers.
  const company = await unwrap(await api.company.$get());
  if (company.onboardingComplete) redirect('/');
  // The server-side draft: the onboarding resumes where it was left, on any device.
  const draft = await unwrap(await api.company['onboarding-draft'].$get());
  return <OnboardingContainer initialDraft={draft} />;
}
