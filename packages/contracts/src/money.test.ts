import { describe, expect, it } from 'vitest';

import {
  CentsSchema,
  MAX_RATE,
  RateSchema,
  applyRate,
  cents,
  rate,
  rateFromPercent,
  rateToPercent,
  roundHalfUp,
  sumCents,
} from './money.ts';

describe('cents / rate', () => {
  it('accepte les entiers sûrs, y compris zéro et les négatifs', () => {
    expect(cents(0)).toBe(0);
    expect(cents(-150)).toBe(-150);
    expect(cents(Number.MAX_SAFE_INTEGER)).toBe(Number.MAX_SAFE_INTEGER);
  });

  it.each([1.5, Number.NaN, Number.POSITIVE_INFINITY, Number.MAX_SAFE_INTEGER + 1])(
    'refuse %s comme montant',
    (value) => {
      expect(() => cents(value)).toThrow(RangeError);
    },
  );

  it('borne les taux à ±999,9999 %', () => {
    expect(rate(MAX_RATE)).toBe(MAX_RATE);
    expect(() => rate(MAX_RATE + 1)).toThrow(RangeError);
    expect(() => rate(0.5)).toThrow(RangeError);
  });

  it('valide via les schémas Zod', () => {
    expect(CentsSchema.safeParse(1234).success).toBe(true);
    expect(CentsSchema.safeParse(12.34).success).toBe(false);
    expect(RateSchema.safeParse(69_000).success).toBe(true);
    expect(RateSchema.safeParse(MAX_RATE + 1).success).toBe(false);
  });
});

describe('rateFromPercent / rateToPercent', () => {
  it.each([
    ['6.9', 69_000],
    ['6.9000', 69_000],
    ['100', 1_000_000],
    ['0.0001', 1],
    ['-0.75', -7_500],
    ['999.9999', MAX_RATE],
  ])('lit "%s" en %i millionièmes', (percent, expected) => {
    expect(rateFromPercent(percent)).toBe(expected);
  });

  it.each(['6.90001', 'abc', '1e3', '', '1000', '6,9', '.5'])('refuse "%s"', (percent) => {
    expect(() => rateFromPercent(percent)).toThrow(RangeError);
  });

  it('écrit au format numeric(7,4) et fait l’aller-retour', () => {
    expect(rateToPercent(rate(69_000))).toBe('6.9000');
    expect(rateToPercent(rate(-7_500))).toBe('-0.7500');
    expect(rateToPercent(rate(1))).toBe('0.0001');
    for (const percent of ['0.0000', '13.0000', '0.6800', '-12.3456']) {
      expect(rateToPercent(rateFromPercent(percent))).toBe(percent);
    }
  });
});

describe('roundHalfUp', () => {
  it.each([
    [5n, 10n, 1n], // demi → s'éloigne de zéro
    [4n, 10n, 0n],
    [15n, 10n, 2n],
    [-5n, 10n, -1n], // symétrique pour les négatifs
    [-4n, 10n, 0n],
    [-15n, 10n, -2n],
    [0n, 10n, 0n],
    [20n, 10n, 2n],
  ])('%s / %s → %s', (numerator, denominator, expected) => {
    expect(roundHalfUp(numerator, denominator)).toBe(expected);
  });

  it('refuse un dénominateur nul ou négatif', () => {
    expect(() => roundHalfUp(1n, 0n)).toThrow(RangeError);
    expect(() => roundHalfUp(1n, -1n)).toThrow(RangeError);
  });
});

describe('applyRate', () => {
  it('cas nominal : 2 000,00 € × 6,90 % = 138,00 €', () => {
    expect(applyRate(cents(200_000), rateFromPercent('6.90'))).toBe(13_800);
  });

  it('arrondit le demi-centime vers le haut', () => {
    // 10,05 € × 50 % = 5,025 € → 5,03 €
    expect(applyRate(cents(1_005), rateFromPercent('50'))).toBe(503);
    // 1,00 € × 100,5 % = 1,005 € → 1,01 € (en flottant, 1.005 * 100 = 100.49999… → 1,00 €)
    expect(applyRate(cents(100), rateFromPercent('100.5'))).toBe(101);
    expect(applyRate(cents(1), rateFromPercent('50'))).toBe(1);
    expect(applyRate(cents(1), rateFromPercent('49.9999'))).toBe(0);
  });

  it('CSG sur 98,25 % : 2 345,67 € → 2 304,62 € (2 304,620775 € exact)', () => {
    expect(applyRate(cents(234_567), rateFromPercent('98.25'))).toBe(230_462);
  });

  it('montants nuls et taux nul', () => {
    expect(applyRate(cents(0), rateFromPercent('6.9'))).toBe(0);
    expect(applyRate(cents(123_456), rateFromPercent('0'))).toBe(0);
  });

  it('est symétrique pour les montants et taux négatifs', () => {
    const r = rateFromPercent('50');
    expect(applyRate(cents(-1_005), r)).toBe(-503);
    expect(applyRate(cents(1_005), rateFromPercent('-50'))).toBe(-503);
    expect(applyRate(cents(-1_005), rateFromPercent('-50'))).toBe(503);
  });

  it('reste exact sur les grands montants', () => {
    expect(applyRate(cents(Number.MAX_SAFE_INTEGER), rateFromPercent('100'))).toBe(
      Number.MAX_SAFE_INTEGER,
    );
    // 90 071 992 547 409,91 € × 0,0001 % : produit > 2^53, calculé sans perte
    expect(applyRate(cents(Number.MAX_SAFE_INTEGER), rate(1))).toBe(9_007_199_255);
  });

  it('lève une erreur si le résultat dépasse les entiers sûrs', () => {
    expect(() => applyRate(cents(Number.MAX_SAFE_INTEGER), rateFromPercent('200'))).toThrow(
      RangeError,
    );
  });
});

describe('sumCents', () => {
  it('additionne exactement, liste vide comprise', () => {
    expect(sumCents([])).toBe(0);
    expect(sumCents([cents(10), cents(20), cents(-5)])).toBe(25);
  });

  it('lève une erreur en cas de dépassement', () => {
    expect(() => sumCents([cents(Number.MAX_SAFE_INTEGER), cents(1)])).toThrow(RangeError);
  });
});
