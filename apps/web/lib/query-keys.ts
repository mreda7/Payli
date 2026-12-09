/** TanStack Query keys of the web app: built here only, never written inline. */
export const queryKeys = {
  companyLookup: (query: string) => ['company', 'lookup', query] as const,
  employeeList: ({ q, page, archived }: { q: string; page: number; archived: boolean }) =>
    ['employees', 'list', { q, page, archived }] as const,
};
