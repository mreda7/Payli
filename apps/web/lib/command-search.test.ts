import { describe, expect, it } from 'vitest';

import { filterCommands, normalizeSearch } from './command-search';

const items = [
  { label: 'Tableau de bord' },
  { label: 'Salariés', keywords: ['équipe', 'employés'] },
  { label: 'Lancer la paie', keywords: ['bulletins'] },
];

describe('normalizeSearch', () => {
  it('drops accents and case', () => {
    expect(normalizeSearch('  Salariés ÉQUIPE ')).toBe('salaries equipe');
  });
});

describe('filterCommands', () => {
  it('keeps every item, in order, for an empty query', () => {
    expect(filterCommands(items, '   ')).toEqual(items);
  });

  it('matches without accents nor case', () => {
    expect(filterCommands(items, 'SALARIES').map((item) => item.label)).toEqual(['Salariés']);
  });

  it('matches the keywords', () => {
    expect(filterCommands(items, 'bulletins').map((item) => item.label)).toEqual([
      'Lancer la paie',
    ]);
  });

  it('needs every word typed', () => {
    expect(filterCommands(items, 'lancer paie').map((item) => item.label)).toEqual([
      'Lancer la paie',
    ]);
    expect(filterCommands(items, 'lancer equipe')).toEqual([]);
  });
});
