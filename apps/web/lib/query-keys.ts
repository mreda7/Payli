/** TanStack Query keys of the web app: built here only, never written inline. */
export const queryKeys = {
  companyLookup: (query: string) => ['company', 'lookup', query] as const,
  /** Every employee query: a write invalidates them all. */
  employees: () => ['employees'] as const,
  /** Scoped to the session's company: a list cached for one account never renders for another. */
  employeeList: ({
    companyId,
    q,
    page,
    archived,
  }: {
    companyId: string;
    q: string;
    page: number;
    archived: boolean;
  }) => ['employees', companyId, 'list', { q, page, archived }] as const,
};
