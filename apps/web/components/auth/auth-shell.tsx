import type { ReactNode } from 'react';

export interface AuthShellProps {
  children: ReactNode;
  brandName: string;
  /** Lucide icon shown in a primary rounded square next to the wordmark. */
  brandIcon: ReactNode;
  footer: string;
}

/**
 * Frame of the pages rendered outside the app shell (log-in, sign-up): a single column, the
 * wordmark at the top, the form centred, the footer at the bottom.
 */
export function AuthShell({ children, brandName, brandIcon, footer }: AuthShellProps) {
  return (
    <div className="flex min-h-svh flex-col bg-background px-6 py-6 text-foreground lg:px-12">
      <header className="flex items-center gap-2">
        <span
          className="flex size-7 items-center justify-center rounded-lg bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          {brandIcon}
        </span>
        <span className="text-base font-semibold tracking-tight">{brandName}</span>
      </header>

      <main className="flex flex-1 items-center justify-center py-12">{children}</main>

      <footer className="text-center text-xs text-muted-foreground">{footer}</footer>
    </div>
  );
}
