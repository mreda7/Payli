'use client';

import type { CompanyLookupResult } from '@payli/contracts';
import { Building2, Search, TriangleAlert } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { useEffect, useId, useState, type KeyboardEvent } from 'react';

import { Alert, AlertDescription } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { formatSiret, splitMatch } from '@/lib/onboarding';
import { cn } from '@/lib/utils';

export type CompanySearchStatus = 'idle' | 'loading' | 'success' | 'unavailable';

export interface CompanySearchProps {
  query: string;
  onQueryChange: (query: string) => void;
  status: CompanySearchStatus;
  results: CompanyLookupResult[];
  /** Already translated message shown when status is 'unavailable'. */
  error?: string | undefined;
  onSelect: (result: CompanyLookupResult) => void;
  onManualEntry: () => void;
}

function HighlightedName({ name, query }: { name: string; query: string }) {
  const parts = splitMatch(name, query);
  if (!parts) return <>{name}</>;
  return (
    <>
      {parts.before}
      <span className="font-semibold text-foreground">{parts.match}</span>
      {parts.after}
    </>
  );
}

/** Search field with its suggestions, following the ARIA combobox / listbox pattern. */
export function CompanySearch({
  query,
  onQueryChange,
  status,
  results,
  error,
  onSelect,
  onManualEntry,
}: CompanySearchProps) {
  const t = useTranslations('onboarding.search');
  const id = useId();
  const inputId = `${id}-input`;
  const listboxId = `${id}-listbox`;
  const optionId = (index: number) => `${id}-option-${String(index)}`;
  const [isOpen, setIsOpen] = useState(true);
  const [activeIndex, setActiveIndex] = useState(0);

  const hasOptions = status === 'success' && results.length > 0;
  const isExpanded = isOpen && hasOptions;
  const safeIndex = Math.min(activeIndex, Math.max(results.length - 1, 0));
  const activeDescendant = isExpanded ? optionId(safeIndex) : undefined;

  // Keeps the active option visible while moving with the arrow keys.
  useEffect(() => {
    if (!isExpanded) return;
    document
      .getElementById(`${id}-option-${String(safeIndex)}`)
      ?.scrollIntoView({ block: 'nearest' });
  }, [id, isExpanded, safeIndex]);

  const pick = (result: CompanyLookupResult) => {
    setIsOpen(false);
    onSelect(result);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    // An IME composition (accents on mobile keyboards) owns the arrow and Enter keys.
    if (event.nativeEvent.isComposing) return;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp': {
        if (!hasOptions) return;
        event.preventDefault();
        if (!isOpen) {
          setIsOpen(true);
          return;
        }
        const step = event.key === 'ArrowDown' ? 1 : -1;
        setActiveIndex((safeIndex + step + results.length) % results.length);
        break;
      }
      case 'Enter': {
        const active = results[safeIndex];
        if (isExpanded && active) {
          event.preventDefault();
          pick(active);
        }
        break;
      }
      case 'Escape':
        if (isExpanded) {
          event.preventDefault();
          setIsOpen(false);
        }
        break;
    }
  };

  const liveMessage =
    status === 'loading'
      ? t('searching')
      : status === 'success'
        ? t('count', { count: results.length })
        : '';

  return (
    <div className="flex flex-col gap-4 rounded-lg border border-primary/20 bg-primary/5 p-4 sm:p-6">
      <div className="flex items-center gap-3">
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground"
          aria-hidden="true"
        >
          <Building2 />
        </span>
        <Label htmlFor={inputId} className="text-sm font-semibold">
          {t('label')}
        </Label>
      </div>

      <div className="relative">
        <Search
          className="pointer-events-none absolute top-1/2 left-3 size-5 -translate-y-1/2 text-muted-foreground"
          aria-hidden="true"
        />
        <Input
          id={inputId}
          role="combobox"
          aria-expanded={isExpanded}
          aria-controls={listboxId}
          aria-activedescendant={activeDescendant}
          aria-autocomplete="list"
          type="text"
          inputMode="search"
          enterKeyHint="search"
          autoComplete="off"
          autoCorrect="off"
          spellCheck={false}
          // The only field of the screen: the user can type right away.
          autoFocus
          placeholder={t('placeholder')}
          className="h-12 bg-background pl-10 text-base sm:h-11"
          value={query}
          onChange={(event) => {
            setIsOpen(true);
            setActiveIndex(0);
            onQueryChange(event.target.value);
          }}
          onFocus={() => {
            setIsOpen(true);
          }}
          onKeyDown={handleKeyDown}
        />
      </div>

      <p className="sr-only" aria-live="polite" role="status">
        {liveMessage}
      </p>

      {status === 'loading' ? (
        <div
          className="flex flex-col overflow-hidden rounded-lg border bg-card"
          aria-hidden="true"
          data-testid="company-search-loading"
        >
          {[0, 1, 2].map((row) => (
            <div
              key={row}
              className="flex min-h-11 flex-col gap-2 border-b px-3 py-3 last:border-b-0"
            >
              <Skeleton className="h-4 w-2/3" />
              <Skeleton className="h-3 w-1/2" />
            </div>
          ))}
        </div>
      ) : null}

      {status === 'success' && results.length === 0 ? (
        <p className="rounded-lg border bg-card px-4 py-6 text-center text-sm text-muted-foreground">
          {t('empty')}
        </p>
      ) : null}

      {status === 'unavailable' ? (
        <Alert className="border-warning/20 bg-warning/10 text-warning">
          <TriangleAlert aria-hidden="true" />
          <AlertDescription className="text-warning">
            <p>{error}</p>
            <Button
              type="button"
              variant="link"
              className="h-auto p-0 text-warning"
              onClick={onManualEntry}
            >
              {t('manualEntry')}
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      {hasOptions ? (
        <ul
          id={listboxId}
          role="listbox"
          aria-label={t('listLabel')}
          hidden={!isOpen}
          className="max-h-96 overflow-y-auto rounded-lg border bg-card"
        >
          {results.map((result, index) => {
            const isActive = index === safeIndex;
            return (
              <li
                key={result.siret}
                id={optionId(index)}
                role="option"
                aria-selected={isActive}
                className={cn(
                  'flex min-h-11 cursor-pointer flex-col gap-2 border-b px-3 py-3 last:border-b-0 sm:flex-row sm:items-center sm:justify-between sm:gap-4',
                  isActive ? 'bg-primary/10' : 'hover:bg-muted',
                )}
                // Keeps the focus in the input, so the keyboard still drives the list.
                onMouseDown={(event) => {
                  event.preventDefault();
                }}
                onMouseMove={() => {
                  if (!isActive) setActiveIndex(index);
                }}
                onClick={() => {
                  pick(result);
                }}
              >
                <div className="flex min-w-0 flex-col gap-0.5">
                  {result.legalName ? (
                    <span className="truncate text-sm text-foreground">
                      <HighlightedName name={result.legalName} query={query} />
                    </span>
                  ) : (
                    <span className="truncate text-sm text-muted-foreground">{t('notPublic')}</span>
                  )}
                  <span className="flex flex-wrap items-center gap-x-2 text-xs text-muted-foreground">
                    <span className="tabular-nums">{formatSiret(result.siret)}</span>
                    {result.city ? (
                      <span>
                        {result.postalCode ? `${result.city} (${result.postalCode})` : result.city}
                      </span>
                    ) : null}
                  </span>
                </div>
                {result.isHeadOffice ? (
                  <Badge variant="secondary" className="bg-primary/10 text-primary">
                    {t('headOffice')}
                  </Badge>
                ) : (
                  <Badge variant="secondary">{t('secondary')}</Badge>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      <Button type="button" variant="link" className="h-auto w-fit p-0" onClick={onManualEntry}>
        {t('notFound')}
      </Button>
    </div>
  );
}
