import { describe, expect, it } from 'vitest';

import { formatTableDate } from './date';

describe('formatTableDate', () => {
  it('shows a calendar date as day/month/year', () => {
    expect(formatTableDate('2026-12-05')).toBe('05/12/2026');
    expect(formatTableDate('2024-09-02')).toBe('02/09/2024');
  });

  it('keeps the first and last days of the year', () => {
    expect(formatTableDate('2025-01-01')).toBe('01/01/2025');
    expect(formatTableDate('2025-12-31')).toBe('31/12/2025');
  });
});
