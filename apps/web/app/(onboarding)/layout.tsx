import { Wallet } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { signOut } from '@/app/(auth)/actions';
import { OnboardingShell } from '@/components/onboarding/onboarding-shell';
import { getSession } from '@/lib/session';

/** Frame of the onboarding: needs a session, but shows no app shell. */
export default async function OnboardingLayout({ children }: { children: ReactNode }) {
  // Proxy only saw a cookie: an expired or revoked session is caught here.
  if (!(await getSession())) redirect('/login');
  const tShell = await getTranslations('auth.shell');
  const tNav = await getTranslations('nav');

  return (
    <OnboardingShell
      brandName={tShell('brandName')}
      brandIcon={<Wallet className="size-4" />}
      footer={tShell('footer', { year: new Date().getFullYear() })}
      logOutLabel={tNav('signOut')}
      logOutAction={signOut}
    >
      {children}
    </OnboardingShell>
  );
}
