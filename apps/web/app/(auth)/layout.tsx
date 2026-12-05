import { Calculator, Landmark, ShieldCheck, Wallet } from 'lucide-react';
import { redirect } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { AuthShell } from '@/components/auth/auth-shell';
import { getSession } from '@/lib/session';

/** Frame of the pages reachable without a session: no app shell. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
  // An open session has nothing to do here: Back after log-in would otherwise show the form
  // again. The dashboard then sends an incomplete company on to the onboarding. When the API
  // cannot tell (network, 5xx), the form still shows: it is how a stale session gets out.
  const session = await getSession().catch(() => null);
  if (session) redirect('/');
  const t = await getTranslations('auth.shell');
  const icon = 'size-4';

  return (
    <AuthShell
      brandName={t('brandName')}
      brandIcon={<Wallet className={icon} />}
      headline={t('headline')}
      subheadline={t('subheadline')}
      points={[
        {
          title: t('points.compliant.title'),
          description: t('points.compliant.description'),
          icon: <Landmark className={icon} />,
        },
        {
          title: t('points.verifiable.title'),
          description: t('points.verifiable.description'),
          icon: <Calculator className={icon} />,
        },
        {
          title: t('points.hosted.title'),
          description: t('points.hosted.description'),
          icon: <ShieldCheck className={icon} />,
        },
      ]}
      footer={t('footer', { year: new Date().getFullYear() })}
    >
      {children}
    </AuthShell>
  );
}
