/** Lower case, without accents: « Salariés » and « salaries » compare equal. */
export function normalizeSearch(text: string): string {
  return text
    .normalize('NFD')
    .replace(/\p{Diacritic}/gu, '')
    .toLowerCase()
    .trim();
}

/**
 * Items of the command menu matching the query: every word typed must appear in the label or
 * one of the keywords. An empty query keeps every item, in its order.
 */
export function filterCommands<T extends { label: string; keywords?: readonly string[] }>(
  items: readonly T[],
  query: string,
): T[] {
  const words = normalizeSearch(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [...items];
  return items.filter((item) => {
    const haystack = normalizeSearch([item.label, ...(item.keywords ?? [])].join(' '));
    return words.every((word) => haystack.includes(word));
  });
}
