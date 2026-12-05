/** TanStack Query keys of the web app: built here only, never written inline. */
export const queryKeys = {
  companyLookup: (query: string) => ['company', 'lookup', query] as const,
};
