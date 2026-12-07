import { redirect } from 'next/navigation';
import type { CSSProperties, ReactNode } from 'react';

import { ApiStatus } from '@/components/api-status';
import { AppHeader } from '@/components/app-shell/app-header';
import { AppSidebar } from '@/components/app-shell/app-sidebar';
import { SidebarInset, SidebarProvider } from '@/components/ui/sidebar';
import { unwrap } from '@/lib/api';
import { createSessionApiClient, getSession } from '@/lib/session';

/** App shell (side menu, top bar) of every page that needs a session. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // Proxy only saw a cookie: an expired or revoked session is caught here.
  if (!(await getSession())) redirect('/login');
  // Guard: until its legal data is complete, the company can only reach the onboarding.
  const api = await createSessionApiClient();
  const company = await unwrap(await api.company.$get());
  if (!company.onboardingComplete) redirect('/onboarding');

  return (
    // 240 px wide, as on the mockup (the component defaults to 256 px).
    <SidebarProvider style={{ '--sidebar-width': '15rem' } as CSSProperties}>
      <AppSidebar companyName={company.legalName} footer={<ApiStatus />} />
      <SidebarInset>
        <AppHeader companyName={company.legalName} />
        {/* SidebarInset is the <main> landmark already. */}
        <div className="flex-1 px-4 py-8 lg:px-8">{children}</div>
      </SidebarInset>
    </SidebarProvider>
  );
}
