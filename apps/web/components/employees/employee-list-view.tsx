'use client';

import type { EmployeeListItem } from '@payli/contracts';
import {
  Archive,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Plus,
  Search,
  SearchX,
} from 'lucide-react';
import type { Route } from 'next';
import Link from 'next/link';
import { useTranslations } from 'next-intl';
import { useId, type ReactNode } from 'react';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button, buttonVariants } from '@/components/ui/button';
import { Card } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from '@/components/ui/table';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { formatTableDate } from '@/lib/date';
import { cn } from '@/lib/utils';

/** Why the list shows no employee: none at all, none archived, or none matching the search. */
export type EmployeeListEmptyReason = 'noEmployee' | 'noArchived' | 'noMatch';

export interface EmployeeListPagination {
  page: number;
  pageCount: number;
  /** Absent on the first page. */
  previousHref?: Route | undefined;
  /** Absent on the last page. */
  nextHref?: Route | undefined;
}

export interface EmployeeListViewProps {
  /** Name typed in the search field. */
  search: string;
  onSearchChange: (search: string) => void;
  /** Archived employees shown instead of the active ones. */
  archived: boolean;
  onArchivedChange: (archived: boolean) => void;
  /** Employees of the page, in the API's order (name, then first name). */
  employees: EmployeeListItem[];
  /** Number of employees matching the filter and the search, all pages included. */
  total: number;
  emptyReason: EmployeeListEmptyReason;
  /** First load: no list to show yet. */
  isLoading: boolean;
  /** Another page, filter or search is loading; the previous list stays on screen meanwhile. */
  isRefreshing: boolean;
  /** Load error, already translated. */
  error?: string | undefined;
  onRetry: () => void;
  /** Absent when the list fits on one page. */
  pagination?: EmployeeListPagination | undefined;
  /** Page to add an employee. */
  addHref: Route;
}

const SKELETON_ROWS = 5;
/** Longest search the API accepts (`EmployeeListQuerySchema.q`). */
const SEARCH_MAX_LENGTH = 100;
const COLUMNS = ['name', 'jobTitle', 'status', 'contractType', 'hireDate', 'nir'] as const;

/** Line drawing of the empty list: an employee card, in the theme tokens. */
function EmptyIllustration() {
  return (
    <svg
      viewBox="0 0 120 88"
      className="h-20 w-28"
      fill="none"
      strokeWidth="2"
      strokeLinecap="round"
      aria-hidden="true"
    >
      <rect x="18" y="14" width="84" height="60" rx="8" className="fill-card stroke-border" />
      <rect x="10" y="22" width="84" height="60" rx="8" className="fill-card stroke-input" />
      <circle cx="34" cy="46" r="9" className="fill-primary/10 stroke-primary" />
      <path d="M22 68c2-6 7-9 12-9s10 3 12 9" className="stroke-primary" />
      <path d="M54 42h28M54 52h20M54 62h24" className="stroke-muted-foreground/40" />
    </svg>
  );
}

export function EmployeeListView({
  search,
  onSearchChange,
  archived,
  onArchivedChange,
  employees,
  total,
  emptyReason,
  isLoading,
  isRefreshing,
  error,
  onRetry,
  pagination,
  addHref,
}: EmployeeListViewProps) {
  const t = useTranslations('employees.list');
  const tForm = useTranslations('employees.form');
  const searchId = useId();

  const isEmpty = !isLoading && !error && employees.length === 0;
  // With no employee at all, the empty state carries the only "Ajouter un salarié" action.
  const showToolbarAdd = !(isEmpty && emptyReason === 'noEmployee');

  const header = (
    <TableHeader className="bg-muted/50">
      <TableRow className="hover:bg-transparent">
        {COLUMNS.map((column) => (
          <TableHead
            key={column}
            scope="col"
            className="h-9 px-4 text-xs font-medium text-muted-foreground"
          >
            {t(`columns.${column}`)}
          </TableHead>
        ))}
      </TableRow>
    </TableHeader>
  );

  return (
    <div className="mx-auto flex w-full max-w-6xl flex-col gap-6">
      <div className="flex flex-col gap-1">
        <h1 className="text-2xl font-semibold tracking-tight">{t('title')}</h1>
        <p className="text-sm text-muted-foreground">{t('description')}</p>
      </div>

      <Card className="gap-0 rounded-lg border py-0 shadow-card ring-0">
        <div className="flex flex-col gap-3 border-b p-4 md:flex-row md:items-center md:justify-between">
          <div className="relative w-full md:max-w-xs">
            <Label htmlFor={searchId} className="sr-only">
              {t('search')}
            </Label>
            <Search
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden="true"
            />
            <Input
              id={searchId}
              type="search"
              enterKeyHint="search"
              autoComplete="off"
              spellCheck={false}
              maxLength={SEARCH_MAX_LENGTH}
              placeholder={t('search')}
              className="pl-8"
              value={search}
              onChange={(event) => {
                onSearchChange(event.target.value);
              }}
            />
          </div>
          {/* Below sm the add button goes full width under the tabs: both fit a 375 px screen. */}
          <div className="flex flex-wrap items-center justify-between gap-3 md:justify-end">
            <Tabs
              value={archived ? 'archived' : 'active'}
              onValueChange={(value) => {
                onArchivedChange(value === 'archived');
              }}
            >
              <TabsList aria-label={t('filter.label')}>
                <TabsTrigger value="active" className="px-3">
                  {t('filter.active')}
                </TabsTrigger>
                <TabsTrigger value="archived" className="px-3">
                  {t('filter.archived')}
                </TabsTrigger>
              </TabsList>
            </Tabs>
            {showToolbarAdd ? (
              <Link href={addHref} className={cn(buttonVariants(), 'w-full sm:w-auto')}>
                <Plus aria-hidden="true" />
                {t('add')}
              </Link>
            ) : null}
          </div>
        </div>

        <p className="sr-only" role="status" aria-live="polite">
          {isLoading || error ? '' : t('count', { count: total })}
        </p>

        {error ? (
          <div className="p-4">
            <Alert variant="destructive">
              <CircleAlert aria-hidden="true" />
              <AlertTitle>{t('error')}</AlertTitle>
              <AlertDescription className="flex flex-col gap-3 text-destructive sm:flex-row sm:items-center sm:justify-between">
                <p>{error}</p>
                <Button type="button" variant="outline" size="sm" onClick={onRetry}>
                  {t('retry')}
                </Button>
              </AlertDescription>
            </Alert>
          </div>
        ) : isLoading ? (
          <Table aria-busy="true">
            {header}
            <TableBody aria-hidden="true">
              {Array.from({ length: SKELETON_ROWS }, (_, row) => (
                <TableRow key={row} className="hover:bg-transparent">
                  {COLUMNS.map((column) => (
                    <TableCell key={column} className="px-4 py-3">
                      <Skeleton className={cn('h-4', column === 'name' ? 'w-32' : 'w-20')} />
                    </TableCell>
                  ))}
                </TableRow>
              ))}
            </TableBody>
          </Table>
        ) : isEmpty ? (
          emptyReason === 'noEmployee' ? (
            <div className="flex flex-col items-center gap-4 px-4 py-16 text-center">
              <EmptyIllustration />
              <div className="flex max-w-sm flex-col gap-1">
                <h2 className="text-base font-semibold">{t('empty.title')}</h2>
                <p className="text-sm text-pretty text-muted-foreground">
                  {t('empty.description')}
                </p>
              </div>
              <Link href={addHref} className={buttonVariants()}>
                <Plus aria-hidden="true" />
                {t('add')}
              </Link>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-3 px-4 py-16 text-center">
              <span
                className="flex size-10 items-center justify-center rounded-full bg-muted text-muted-foreground"
                aria-hidden="true"
              >
                {emptyReason === 'noMatch' ? <SearchX /> : <Archive />}
              </span>
              <p className="text-sm text-muted-foreground">
                {emptyReason === 'noMatch' ? t('empty.search') : t('empty.archived')}
              </p>
            </div>
          )
        ) : (
          // The table scrolls sideways on mobile: the region takes the focus, so the keyboard can
          // scroll it too (the container of `Table` cannot be focused).
          <div
            role="region"
            aria-label={t('title')}
            tabIndex={0}
            className="overflow-x-auto outline-none focus-visible:ring-3 focus-visible:ring-ring/50 *:data-[slot=table-container]:overflow-visible"
          >
            <Table
              aria-busy={isRefreshing}
              className={cn('transition-opacity', isRefreshing && 'opacity-60')}
            >
              {header}
              <TableBody>
                {employees.map((employee) => (
                  // The name link covers the row: a click anywhere on it opens the file.
                  <TableRow key={employee.id} className="relative hover:bg-muted">
                    <TableCell className="px-4 py-3">
                      <Link
                        href={`/employees/${employee.id}`}
                        className="rounded-sm outline-none after:absolute after:inset-0 focus-visible:ring-3 focus-visible:ring-ring/50"
                      >
                        <span className="font-medium">{employee.lastName}</span>{' '}
                        <span className="text-muted-foreground">{employee.firstName}</span>
                      </Link>
                    </TableCell>
                    <TableCell className="px-4 py-3">{employee.jobTitle}</TableCell>
                    <TableCell className="px-4 py-3">
                      <Badge variant="secondary">
                        {employee.status === 'cadre'
                          ? tForm('statuses.cadre')
                          : tForm('statuses.nonCadre')}
                      </Badge>
                    </TableCell>
                    <TableCell className="px-4 py-3">
                      {employee.contractType === 'CDI'
                        ? tForm('contractTypes.cdi')
                        : tForm('contractTypes.cdd')}
                    </TableCell>
                    <TableCell className="px-4 py-3 tabular-nums">
                      {formatTableDate(employee.hireDate)}
                    </TableCell>
                    <TableCell className="px-4 py-3 text-muted-foreground tabular-nums">
                      {employee.maskedNir}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}

        {pagination && !error ? (
          <nav
            aria-label={t('pagination.label')}
            className="flex items-center justify-between gap-3 border-t px-4 py-3"
          >
            <p className="text-sm text-muted-foreground tabular-nums">
              {t('pagination.summary', {
                page: pagination.page,
                pageCount: pagination.pageCount,
              })}
            </p>
            <div className="flex items-center gap-2">
              <PageLink
                href={pagination.previousHref}
                label={t('pagination.previous')}
                icon={<ChevronLeft aria-hidden="true" />}
              />
              <PageLink
                href={pagination.nextHref}
                label={t('pagination.next')}
                icon={<ChevronRight aria-hidden="true" />}
                iconAfter
              />
            </div>
          </nav>
        ) : null}
      </Card>
    </div>
  );
}

interface PageLinkProps {
  /** Absent at either end of the list: the link shows, disabled. */
  href?: Route | undefined;
  label: string;
  icon: ReactNode;
  iconAfter?: boolean;
}

/** "Page précédente" / "Page suivante": a link, so the page lives in the URL and the history. */
function PageLink({ href, label, icon, iconAfter = false }: PageLinkProps) {
  const className = buttonVariants({ variant: 'outline', size: 'sm' });
  // The label stays in the accessible name; under `sm` only the chevron shows.
  const content = (
    <>
      {iconAfter ? null : icon}
      <span className="sr-only sm:not-sr-only">{label}</span>
      {iconAfter ? icon : null}
    </>
  );
  if (!href) {
    return (
      <span aria-disabled="true" className={cn(className, 'pointer-events-none opacity-50')}>
        {content}
      </span>
    );
  }
  return (
    <Link href={href} className={className}>
      {content}
    </Link>
  );
}
