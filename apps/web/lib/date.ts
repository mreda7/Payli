/**
 * Calendar date (`YYYY-MM-DD`, as the API sends it) shown in a table: `05/12/2026`. Read as text,
 * never through `Date`: no time zone can move it to the day before.
 */
export function formatTableDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-');
  return `${day ?? ''}/${month ?? ''}/${year ?? ''}`;
}
