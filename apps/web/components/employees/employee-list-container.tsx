'use client';

import { EMPLOYEE_PAGE_SIZE } from '@payli/contracts';
import { keepPreviousData, useQuery } from '@tanstack/react-query';
import type { Route } from 'next';
import { useRouter } from 'next/navigation';
import { useTranslations } from 'next-intl';
import { useEffect, useState } from 'react';

import { listEmployees } from '@/app/(app)/employees/actions';
import {
  EmployeeListView,
  type EmployeeListEmptyReason,
} from '@/components/employees/employee-list-view';
import { useDebouncedValue } from '@/hooks/use-debounced-value';
import { abortable } from '@/lib/abortable';
import { ApiClientError } from '@/lib/api';
import { employeeListHref, pageCount } from '@/lib/employee-list';
import { describeError } from '@/lib/errors';
import { queryKeys } from '@/lib/query-keys';

/** Wait after the last keystroke before searching. */
const SEARCH_DEBOUNCE_MS = 300;

const ADD_EMPLOYEE_HREF: Route = '/employees/new';

export interface EmployeeListContainerProps {
  /** Company of the session: scopes the cached list. */
  companyId: string;
  /** Page and filter read from the URL by the page. */
  page: number;
  archived: boolean;
}

export function EmployeeListContainer({ companyId, page, archived }: EmployeeListContainerProps) {
  const router = useRouter();
  const tErrors = useTranslations('errors');
  // The search text stays here, never in the URL: a name stays out of the history and the logs.
  const [search, setSearch] = useState('');
  const q = useDebouncedValue(search.trim(), SEARCH_DEBOUNCE_MS);

  // A new search starts from the first page, once the debounced text changes (resetting at each
  // keystroke would briefly load page 1 of the unfiltered list). `pageQ` is the search the URL
  // page applies to; until the URL is back on page 1, the new search is queried on page 1.
  const [pageQ, setPageQ] = useState(q);
  if (q !== pageQ && page === 1) setPageQ(q);
  const isNewSearch = q !== pageQ;
  const queryPage = isNewSearch ? 1 : page;
  useEffect(() => {
    if (isNewSearch) router.replace(employeeListHref({ page: 1, archived }));
  }, [isNewSearch, archived, router]);

  const list = useQuery({
    queryKey: queryKeys.employeeList({ companyId, q, page: queryPage, archived }),
    // Leaving a query aborts its signal, so a late answer never shows for the new one.
    queryFn: async ({ signal }) => {
      const result = await abortable(
        listEmployees({ companyId, q, page: queryPage, archived }),
        signal,
      );
      if (!result.ok) {
        const { status, code, message, details } = result.error;
        throw new ApiClientError(status, code, message, details);
      }
      // The filter and search the list answers: the empty state follows the list on screen.
      return { ...result.data, q, archived };
    },
    // The previous list stays on screen while the next page, filter or search loads (the page
    // remounts this container for another company, so it never shows another company's rows).
    placeholderData: keepPreviousData,
  });

  const data = list.data;
  const pages = data ? pageCount(data.total, EMPLOYEE_PAGE_SIZE) : 1;

  // A page past the end (old link, employees archived meanwhile) goes to the last page.
  const isPastEnd = data !== undefined && !list.isPlaceholderData && queryPage > pages;
  useEffect(() => {
    if (isPastEnd) router.replace(employeeListHref({ page: pages, archived }));
  }, [isPastEnd, pages, archived, router]);

  const emptyReason: EmployeeListEmptyReason = data?.q
    ? 'noMatch'
    : data?.archived
      ? 'noArchived'
      : 'noEmployee';

  return (
    <EmployeeListView
      search={search}
      onSearchChange={setSearch}
      archived={archived}
      onArchivedChange={(next) => {
        router.push(employeeListHref({ page: 1, archived: next }));
      }}
      employees={data?.items ?? []}
      total={data?.total ?? 0}
      emptyReason={emptyReason}
      isLoading={list.isPending}
      // A stale cached page refetches in the background: it shows as busy too.
      isRefreshing={list.isPlaceholderData || (list.isFetching && !list.isPending)}
      error={list.isError ? describeError(list.error, tErrors).message : undefined}
      onRetry={() => {
        void list.refetch();
      }}
      pagination={
        data && (pages > 1 || queryPage > 1)
          ? {
              page: queryPage,
              pageCount: pages,
              previousHref:
                queryPage > 1 ? employeeListHref({ page: queryPage - 1, archived }) : undefined,
              nextHref:
                queryPage < pages ? employeeListHref({ page: queryPage + 1, archived }) : undefined,
            }
          : undefined
      }
      addHref={ADD_EMPLOYEE_HREF}
    />
  );
}
