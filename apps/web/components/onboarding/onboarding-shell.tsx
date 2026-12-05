import type { ReactNode } from 'react';

import { Button } from '@/components/ui/button';

export interface OnboardingShellProps {
  children: ReactNode;
  brandName: string;
  /** Lucide icon shown in a primary rounded square next to the wordmark. */
  brandIcon: ReactNode;
  footer: string;
  logOutLabel: string;
  /** Server Action run by the log-out form: works before hydration, without JavaScript. */
  logOutAction: () => Promise<void>;
}

/** Frame of the onboarding: signed in, but outside the app shell (no sidebar yet). */
export function OnboardingShell({
  children,
  brandName,
  brandIcon,
  footer,
  logOutLabel,
  logOutAction,
}: OnboardingShellProps) {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground">
      <header className="flex items-center justify-between gap-4 border-b p-4 sm:px-10">
        <div className="flex items-center gap-2">
          <span
            className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            {brandIcon}
          </span>
          <span className="text-base font-semibold tracking-tight">{brandName}</span>
        </div>
        <form action={logOutAction}>
          <Button type="submit" variant="ghost">
            {logOutLabel}
          </Button>
        </form>
      </header>
      <main className="flex flex-1 justify-center px-4 py-8 sm:px-6 sm:py-12">
        <div className="w-full max-w-2xl">{children}</div>
      </main>
      <footer className="p-6 text-center text-xs text-muted-foreground">{footer}</footer>
    </div>
  );
}
