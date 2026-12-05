import { redirect } from 'next/navigation';
import type { ReactNode } from 'react';

import { ApiStatus } from '@/components/api-status';
import { AppSidebar } from '@/components/app-sidebar';
import { SidebarInset, SidebarProvider, SidebarTrigger } from '@/components/ui/sidebar';
import { unwrap } from '@/lib/api';
import { createSessionApiClient, getSession } from '@/lib/session';

/** App shell (sidebar, header) of every page that needs a session. */
export default async function AppLayout({ children }: { children: ReactNode }) {
  // Proxy only saw a cookie: an expired or revoked session is caught here.
  if (!(await getSession())) redirect('/login');
  // Guard: until its legal data is complete, the company can only reach the onboarding.
  const api = await createSessionApiClient();
  const company = await unwrap(await api.company.$get());
  if (!company.onboardingComplete) redirect('/onboarding');

  return (
    <SidebarProvider>
      <AppSidebar />
      <SidebarInset>
        <header className="flex h-14 shrink-0 items-center gap-2 border-b px-4">
          <SidebarTrigger />
          <div className="ml-auto">
            <ApiStatus />
          </div>
        </header>
        <main className="flex-1 p-6">{children}</main>
      </SidebarInset>
    </SidebarProvider>
  );
}
