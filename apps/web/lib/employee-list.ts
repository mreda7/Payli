/**
 * URL state of the employee list: only the page and the active / archived filter. The search
 * text stays in the component: a person's name never reaches the history or the access logs.
 */
import type { Route } from 'next';

export interface EmployeeListParams {
  page: number;
  archived: boolean;
}

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

/** Page and filter of the list, read from the URL; anything unexpected falls back to the default. */
export function readEmployeeListParams(searchParams: SearchParams): EmployeeListParams {
  const rawPage = first(searchParams['page']) ?? '';
  const page = /^\d+$/.test(rawPage) ? Number(rawPage) : 1;
  return {
    page: Number.isSafeInteger(page) && page >= 1 ? page : 1,
    archived: first(searchParams['archived']) === 'true',
  };
}

/** Address of a page of the list; the defaults (page 1, active employees) stay out of the URL. */
export function employeeListHref({ page, archived }: EmployeeListParams): Route {
  const params = new URLSearchParams();
  if (archived) params.set('archived', 'true');
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query === '' ? '/employees' : `/employees?${query}`;
}

/** Number of pages of a list: at least one, the last one possibly partial. */
export function pageCount(total: number, pageSize: number): number {
  return Math.max(1, Math.ceil(total / pageSize));
}
