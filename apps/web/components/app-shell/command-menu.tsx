'use client';

import { CornerDownLeft, Search } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useId, useMemo, useState, type KeyboardEvent } from 'react';

import { ACTIONS, MAIN_NAV, WORKSPACE_NAV } from '@/components/app-shell/nav-items';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { Kbd } from '@/components/ui/kbd';
import { filterCommands } from '@/lib/command-search';
import { cn } from '@/lib/utils';

export interface CommandMenuProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

interface Command {
  id: string;
  group: 'pages' | 'actions';
  label: string;
  keywords: string[];
  icon: LucideIcon;
  /** Absent until the page or action exists: listed, but not selectable. */
  href?: Route | undefined;
}

/**
 * Command palette opened by the search bar or ⌘K / Ctrl+K: filters pages and actions as you
 * type, arrows move, Enter opens, Escape closes. ARIA combobox with its listbox below.
 */
export function CommandMenu({ open, onOpenChange }: CommandMenuProps) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        showCloseButton={false}
        className="top-24 translate-y-0 gap-0 overflow-hidden p-0 sm:max-w-xl"
      >
        {/* Remounted on each opening: the query and the selection start afresh. */}
        {open ? (
          <CommandMenuBody
            onClose={() => {
              onOpenChange(false);
            }}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  );
}

function CommandMenuBody({ onClose }: { onClose: () => void }) {
  const t = useTranslations('shell.commands');
  const tNav = useTranslations('nav');
  const router = useRouter();
  const listId = useId();
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);

  const commands = useMemo<Command[]>(
    () => [
      ...[...MAIN_NAV, ...WORKSPACE_NAV].map((item) => ({
        id: `page-${item.key}`,
        group: 'pages' as const,
        label: tNav(item.key),
        keywords: [t(`keywords.${item.key}`)],
        icon: item.icon,
        href: item.href,
      })),
      ...ACTIONS.map((item) => ({
        id: `action-${item.key}`,
        group: 'actions' as const,
        label: t(`actions.${item.key}`),
        keywords: [t(`keywords.${item.key}`)],
        icon: item.icon,
        href: item.href,
      })),
    ],
    [t, tNav],
  );

  const results = filterCommands(commands, query);
  // Arrows only stop on commands that can run.
  const selectable = results.filter((command) => command.href !== undefined);
  const active = selectable[Math.min(activeIndex, selectable.length - 1)];

  function run(command: Command | undefined) {
    if (!command?.href) return;
    onClose();
    router.push(command.href);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLInputElement>) {
    if (event.nativeEvent.isComposing || selectable.length === 0) return;
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      const step = event.key === 'ArrowDown' ? 1 : -1;
      const current = active ? selectable.indexOf(active) : 0;
      setActiveIndex((current + step + selectable.length) % selectable.length);
    } else if (event.key === 'Enter') {
      event.preventDefault();
      run(active);
    }
  }

  const groups = (['pages', 'actions'] as const)
    .map((group) => ({ group, items: results.filter((command) => command.group === group) }))
    .filter(({ items }) => items.length > 0);

  return (
    <>
      <DialogTitle className="sr-only">{t('title')}</DialogTitle>
      <div className="flex h-13 items-center gap-3 border-b px-4">
        <Search className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
        <input
          autoFocus
          type="text"
          role="combobox"
          aria-expanded="true"
          aria-controls={listId}
          aria-autocomplete="list"
          aria-label={t('placeholder')}
          aria-activedescendant={active ? `${listId}-${active.id}` : undefined}
          autoComplete="off"
          placeholder={t('placeholder')}
          className="h-full flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground"
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setActiveIndex(0);
          }}
          onKeyDown={handleKeyDown}
        />
        <Kbd>esc</Kbd>
      </div>

      <div
        id={listId}
        role="listbox"
        aria-label={t('title')}
        className="max-h-80 overflow-y-auto p-2"
      >
        {groups.length === 0 ? (
          <p className="px-4 py-8 text-center text-sm text-muted-foreground">
            {t('empty', { query: query.trim() })}
          </p>
        ) : (
          groups.map(({ group, items }) => (
            <div key={group} role="group" aria-labelledby={`${listId}-${group}`}>
              <p id={`${listId}-${group}`} className="px-2 pt-2 pb-1 text-xs text-muted-foreground">
                {t(`groups.${group}`)}
              </p>
              {items.map((command) => {
                const Icon = command.icon;
                const isActive = command === active;
                const disabled = command.href === undefined;
                return (
                  <div
                    key={command.id}
                    id={`${listId}-${command.id}`}
                    role="option"
                    aria-selected={isActive}
                    aria-disabled={disabled ? true : undefined}
                    className={cn(
                      'flex h-9 items-center gap-3 rounded-md px-2.5 text-sm',
                      isActive && 'bg-accent',
                      disabled ? 'text-muted-foreground' : 'cursor-pointer',
                    )}
                    onPointerMove={() => {
                      if (!disabled) setActiveIndex(selectable.indexOf(command));
                    }}
                    onClick={() => {
                      run(command);
                    }}
                  >
                    <Icon
                      className={cn('size-4', isActive ? 'text-primary' : 'text-muted-foreground')}
                      aria-hidden="true"
                    />
                    {command.label}
                    {disabled ? (
                      <span className="ml-auto text-xs text-muted-foreground">{t('soon')}</span>
                    ) : isActive ? (
                      <CornerDownLeft
                        className="ml-auto size-3.5 text-muted-foreground"
                        aria-hidden="true"
                      />
                    ) : null}
                  </div>
                );
              })}
            </div>
          ))
        )}
      </div>

      <div
        className="flex gap-4 border-t px-4 py-2.5 text-xs text-muted-foreground"
        aria-hidden="true"
      >
        <span className="flex items-center gap-1.5">
          <Kbd>↑</Kbd>
          <Kbd>↓</Kbd>
          {t('hints.navigate')}
        </span>
        <span className="flex items-center gap-1.5">
          <Kbd>↵</Kbd>
          {t('hints.open')}
        </span>
      </div>
    </>
  );
}
