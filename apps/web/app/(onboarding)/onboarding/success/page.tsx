import type { Metadata } from 'next';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';

import { OnboardingSuccessView } from '@/components/onboarding/onboarding-success-view';
import { unwrap } from '@/lib/api';
import { createSessionApiClient } from '@/lib/session';

export async function generateMetadata(): Promise<Metadata> {
  const t = await getTranslations('onboarding.success');
  return { title: t('title') };
}

/**
 * Screen shown once the company is saved. A route of its own, not a state of the onboarding
 * container: the container refreshes the router on its way here, so Back to /onboarding asks the
 * server again and its redirect sends a complete company on to the dashboard.
 */
export default async function OnboardingSuccessPage() {
  const api = await createSessionApiClient();
  const company = await unwrap(await api.company.$get());
  if (!company.onboardingComplete) redirect('/onboarding');
  // Until the employee list exists, "Ajoute ton premier salarié" leads to the dashboard.
  return <OnboardingSuccessView legalName={company.legalName ?? ''} nextHref="/" />;
}
