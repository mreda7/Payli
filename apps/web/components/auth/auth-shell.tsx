import type { ReactNode } from 'react';

export interface AuthShellPoint {
  title: string;
  description: string;
  icon: ReactNode;
}

export interface AuthShellProps {
  children: ReactNode;
  brandName: string;
  /** Lucide icon shown in a primary rounded square next to the wordmark. */
  brandIcon: ReactNode;
  headline: string;
  subheadline: string;
  points: AuthShellPoint[];
  footer: string;
}

/**
 * Frame of the pages rendered outside the app shell (log-in, sign-up): the form column on the
 * left, the brand panel on the right. Below `lg` only the form column is shown.
 */
export function AuthShell({
  children,
  brandName,
  brandIcon,
  headline,
  subheadline,
  points,
  footer,
}: AuthShellProps) {
  return (
    <div className="flex min-h-svh flex-col bg-background text-foreground lg:flex-row">
      <div className="flex flex-1 flex-col lg:w-1/2">
        <header className="flex items-center gap-2 p-6 sm:px-10">
          <span
            className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground"
            aria-hidden="true"
          >
            {brandIcon}
          </span>
          <span className="text-base font-semibold tracking-tight">{brandName}</span>
        </header>

        <main className="flex flex-1 items-center justify-center px-6 py-8 sm:px-10">
          {children}
        </main>

        <footer className="p-6 text-center text-xs text-muted-foreground sm:px-10 lg:text-left">
          {footer}
        </footer>
      </div>

      <aside
        className="hidden flex-1 flex-col justify-center bg-primary p-12 text-primary-foreground lg:flex lg:w-1/2 xl:px-20"
        aria-label={brandName}
      >
        <div className="flex max-w-lg flex-col gap-10">
          <div className="flex flex-col gap-4">
            <h2 className="text-3xl font-semibold tracking-tight text-balance">{headline}</h2>
            <p className="text-base leading-relaxed text-pretty text-primary-foreground/80">
              {subheadline}
            </p>
          </div>

          <ul className="flex flex-col gap-3">
            {points.map((point) => (
              <li
                key={point.title}
                className="flex items-start gap-4 rounded-lg border border-primary-foreground/20 bg-primary-foreground/10 p-4"
              >
                <span
                  className="flex size-9 shrink-0 items-center justify-center rounded-full bg-primary-foreground text-primary"
                  aria-hidden="true"
                >
                  {point.icon}
                </span>
                <div className="flex flex-col gap-1">
                  <p className="text-sm font-semibold">{point.title}</p>
                  <p className="text-sm leading-relaxed text-primary-foreground/80">
                    {point.description}
                  </p>
                </div>
              </li>
            ))}
          </ul>
        </div>
      </aside>
    </div>
  );
}
