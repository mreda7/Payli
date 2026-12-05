import { Calculator, Landmark, ShieldCheck, Wallet } from 'lucide-react';
import { getTranslations } from 'next-intl/server';
import type { ReactNode } from 'react';

import { AuthShell } from '@/components/auth/auth-shell';

/** Frame of the pages reachable without a session: no app shell. */
export default async function AuthLayout({ children }: { children: ReactNode }) {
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
