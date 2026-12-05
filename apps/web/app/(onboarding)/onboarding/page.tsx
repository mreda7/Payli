import type { Metadata } from 'next';
import { getTranslations } from 'next-intl/server';

import { OnboardingContainer } from '@/components/onboarding/onboarding-container';
import { unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('onboarding');
  return { title: t('metadataTitle') };
}

export default async function OnboardingPage() {
  // The server-side draft: the onboarding resumes where it was left, on any device.
  const api = await createSessionApiClient();
  const draft = await unwrap(await api.company['onboarding-draft'].$get());
  return <OnboardingContainer initialDraft={draft} />;
}
