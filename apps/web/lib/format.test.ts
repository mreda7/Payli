import { cents } from '@payli/contracts';
import { describe, expect, it } from 'vitest';

import { formatCents } from './format';

// Intl insère des espaces insécables (U+00A0, U+202F) : on les normalise pour comparer.
const plain = (value: string) => value.replace(/[\u00a0\u202f]/g, ' ');

describe('formatCents', () => {
  it.each([
    [123_456, '1 234,56 €'],
    [0, '0,00 €'],
    [5, '0,05 €'],
    [-1_050, '-10,50 €'],
    [100_000_000, '1 000 000,00 €'],
  ])('%i centimes → %s', (amount, expected) => {
    expect(plain(formatCents(cents(amount), 'fr'))).toBe(expected);
  });

  it('reste exact sur les grands montants (aucune division flottante)', () => {
    expect(plain(formatCents(cents(Number.MAX_SAFE_INTEGER), 'fr'))).toBe(
      '90 071 992 547 409,91 €',
    );
  });

  it('suit la locale demandée', () => {
    expect(formatCents(cents(123_456), 'en')).toBe('€1,234.56');
  });
});
