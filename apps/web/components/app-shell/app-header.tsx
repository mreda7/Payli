'use client';

import { Bell, BellOff, Play, Search } from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { CommandMenu } from '@/components/app-shell/command-menu';
import { activeNavKey } from '@/components/app-shell/nav-items';
import { Button, buttonVariants } from '@/components/ui/button';
import { Kbd } from '@/components/ui/kbd';
import {
  Popover,
  PopoverContent,
  PopoverDescription,
  PopoverTitle,
  PopoverTrigger,
} from '@/components/ui/popover';
import { SidebarTrigger } from '@/components/ui/sidebar';

export interface AppHeaderProps {
  /** Legal name of the company, first crumb; null while the onboarding has not set it. */
  companyName: string | null;
  /** Page that starts the month's payroll; absent until it exists: the button shows, disabled. */
  runPayrollHref?: Route | undefined;
}

/**
 * Sticky top bar: menu button, crumbs, search (opens the command menu, also on ⌘K / Ctrl+K),
 * notifications and the "Lancer la paie" action.
 */
export function AppHeader({ companyName, runPayrollHref }: AppHeaderProps) {
  const t = useTranslations('shell.header');
  const tNav = useTranslations('nav');
  const pathname = usePathname();
  const current = activeNavKey(pathname);
  const [commandsOpen, setCommandsOpen] = useState(false);

  // ⌘K on macOS, Ctrl+K elsewhere: opens or closes the command menu from anywhere, fields too.
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key.toLowerCase() !== 'k' || !(event.metaKey || event.ctrlKey)) return;
      event.preventDefault();
      setCommandsOpen((open) => !open);
    }
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
    };
  }, []);

  const runPayrollContent = (
    <>
      <Play aria-hidden="true" />
      <span className="hidden sm:inline">{t('runPayroll')}</span>
    </>
  );

  return (
    <header className="sticky top-0 z-20 flex h-14 shrink-0 items-center gap-4 border-b bg-background/80 px-4 backdrop-blur-md lg:px-8">
      <SidebarTrigger className="text-muted-foreground md:hidden" />

      <nav aria-label={t('breadcrumb')} className="hidden min-w-0 lg:block">
        <ol className="flex items-center gap-2 text-md whitespace-nowrap text-muted-foreground">
          <li className="max-w-48 truncate">{companyName ?? t('product')}</li>
          {current ? (
            <>
              <li aria-hidden="true">/</li>
              <li aria-current="page" className="font-medium text-foreground">
                {tNav(current)}
              </li>
            </>
          ) : null}
        </ol>
      </nav>

      <button
        type="button"
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        className="mx-auto flex h-8 w-full max-w-md min-w-0 items-center gap-2 rounded-md border bg-card pr-1.5 pl-3 text-md text-muted-foreground shadow-control transition-colors hover:border-input hover:text-foreground"
        onClick={() => {
          setCommandsOpen(true);
        }}
      >
        <Search className="size-4 shrink-0" aria-hidden="true" />
        <span className="flex-1 truncate text-left">{t('search')}</span>
        <Kbd className="hidden sm:inline-flex">⌘K</Kbd>
      </button>

      <div className="flex shrink-0 items-center gap-2">
        <Popover>
          <PopoverTrigger
            render={
              <Button
                variant="ghost"
                size="icon"
                className="text-muted-foreground"
                aria-label={t('notifications.label')}
              />
            }
          >
            <Bell aria-hidden="true" />
          </PopoverTrigger>
          <PopoverContent align="end" className="w-80 gap-0 p-0">
            <div className="border-b px-4 py-3">
              <PopoverTitle className="text-sm font-semibold">
                {t('notifications.title')}
              </PopoverTitle>
            </div>
            <div className="flex flex-col items-center gap-2 px-6 py-8 text-center">
              <span
                className="flex size-9 items-center justify-center rounded-full bg-muted text-muted-foreground"
                aria-hidden="true"
              >
                <BellOff className="size-4" />
              </span>
              <p className="text-sm font-medium">{t('notifications.empty')}</p>
              <PopoverDescription className="text-xs text-pretty text-muted-foreground">
                {t('notifications.emptyHint')}
              </PopoverDescription>
            </div>
          </PopoverContent>
        </Popover>

        {runPayrollHref ? (
          // A link styled as a button: it navigates, so it must announce itself as a link.
          <Link href={runPayrollHref} aria-label={t('runPayroll')} className={buttonVariants()}>
            {runPayrollContent}
          </Link>
        ) : (
          // The tooltip sits on the wrapper: a disabled button ignores the pointer.
          <span className="inline-flex cursor-not-allowed" title={t('comingSoon')}>
            <Button disabled aria-label={t('runPayroll')}>
              {runPayrollContent}
            </Button>
          </span>
        )}
      </div>

      <CommandMenu open={commandsOpen} onOpenChange={setCommandsOpen} />
    </header>
  );
}
