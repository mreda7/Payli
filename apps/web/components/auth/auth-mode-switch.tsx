import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';

export interface AuthModeSwitchProps {
  current: 'login' | 'signUp';
  /** Link to the other page: sign-up from the log-in page, and the reverse. */
  otherHref: Route;
}

const segment =
  'flex h-8 items-center justify-center rounded-md text-md font-medium transition-colors';

/**
 * Segmented control between the log-in and sign-up pages. They are two routes, so it is a
 * navigation (the current page marked with `aria-current`), not a tab list.
 */
export function AuthModeSwitch({ current, otherHref }: AuthModeSwitchProps) {
  const t = useTranslations('auth.mode');
  const other = current === 'login' ? 'signUp' : 'login';

  const currentItem = (
    <span key={current} aria-current="page" className={`${segment} border bg-card`}>
      {t(current)}
    </span>
  );
  // `replace`: the log-in and sign-up pages share one history entry.
  const otherItem = (
    <Link
      key={other}
      href={otherHref}
      replace
      className={`${segment} text-muted-foreground transition-colors hover:text-foreground`}
    >
      {t(other)}
    </Link>
  );

  return (
    <nav aria-label={t('label')} className="grid grid-cols-2 gap-1 rounded-lg border bg-muted p-1">
      {current === 'login' ? [currentItem, otherItem] : [otherItem, currentItem]}
    </nav>
  );
}
