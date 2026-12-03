/**
 * Montants et taux de paie : représentation exacte, sans virgule flottante.
 *
 * - `Cents` : montant en centimes, entier JavaScript sûr (`Number.isSafeInteger`).
 *   En base : `bigint`.
 * - `Rate` : taux entier en **millionièmes** (basis points × 100). 1 = 0,0001 %,
 *   6,90 % = 69_000, 100 % = 1_000_000. Correspond exactement au `numeric(7,4)`
 *   en pourcentage stocké en base (`6.9000`). Choix retenu face à `decimal.js` :
 *   aucune dépendance, comparaisons et sérialisation triviales, et le calcul
 *   `base × taux` est exact via `bigint`.
 * - Arrondi au centime « demi supérieur » en valeur absolue (half away from zero) :
 *   0,5 centime → 1 centime, -0,5 centime → -1 centime. L'arrondi est symétrique,
 *   donc `applyRate(-b, r) === -applyRate(b, r)`.
 */
import { z } from 'zod';

/** Plus grand taux représentable en `numeric(7,4)` : 999,9999 %. */
export const MAX_RATE = 9_999_999;
/** Dénominateur de `Rate` : 1_000_000 millionièmes = 100 %. */
export const RATE_SCALE = 1_000_000;

export const CentsSchema = z.int().brand<'Cents'>();
export type Cents = z.infer<typeof CentsSchema>;

export const RateSchema = z.int().min(-MAX_RATE).max(MAX_RATE).brand<'Rate'>();
export type Rate = z.infer<typeof RateSchema>;

/** Construit un `Cents` à partir d'un entier sûr. Lève `RangeError` sinon. */
export function cents(value: number): Cents {
  if (!Number.isSafeInteger(value)) {
    throw new RangeError(`Montant invalide : ${String(value)} n'est pas un entier de centimes sûr`);
  }
  return value as Cents;
}

/** Construit un `Rate` à partir d'un entier en millionièmes. Lève `RangeError` sinon. */
export function rate(value: number): Rate {
  if (!Number.isSafeInteger(value) || Math.abs(value) > MAX_RATE) {
    throw new RangeError(`Taux invalide : ${String(value)} (entier en millionièmes attendu)`);
  }
  return value as Rate;
}

const PERCENT_PATTERN = /^(-?)(\d{1,3})(?:\.(\d{1,4}))?$/;

/**
 * Lit un pourcentage décimal exact (format `numeric(7,4)` de Postgres) : `"6.9"`,
 * `"6.9000"`, `"-0.75"`. Au plus 4 décimales, sans notation exponentielle.
 */
export function rateFromPercent(percent: string): Rate {
  const match = PERCENT_PATTERN.exec(percent);
  if (!match) {
    throw new RangeError(`Pourcentage invalide : "${percent}" (format attendu : 123.4567)`);
  }
  const [, sign = '', units = '0', decimals = ''] = match;
  const magnitude = Number(units) * 10_000 + Number(decimals.padEnd(4, '0'));
  return rate(sign === '-' ? -magnitude : magnitude);
}

/** Écrit un `Rate` en pourcentage à 4 décimales, au format `numeric(7,4)` : `"6.9000"`. */
export function rateToPercent(value: Rate): string {
  const magnitude = Math.abs(value);
  const units = Math.trunc(magnitude / 10_000);
  const decimals = String(magnitude % 10_000).padStart(4, '0');
  return `${value < 0 ? '-' : ''}${String(units)}.${decimals}`;
}

/**
 * Division entière arrondie au plus proche, les demis s'éloignant de zéro.
 * `denominator` doit être strictement positif.
 */
export function roundHalfUp(numerator: bigint, denominator: bigint): bigint {
  if (denominator <= 0n) {
    throw new RangeError('Le dénominateur doit être strictement positif');
  }
  const quotient = numerator / denominator; // tronqué vers zéro
  const remainder = numerator % denominator; // même signe que numerator
  const absRemainder = remainder < 0n ? -remainder : remainder;
  if (2n * absRemainder < denominator) {
    return quotient;
  }
  return numerator < 0n ? quotient - 1n : quotient + 1n;
}

function centsFromBigInt(value: bigint): Cents {
  if (value > BigInt(Number.MAX_SAFE_INTEGER) || value < BigInt(Number.MIN_SAFE_INTEGER)) {
    throw new RangeError(`Montant hors limites : ${String(value)} centimes`);
  }
  return Number(value) as Cents;
}

/** `base × taux`, arrondi au centime (demi supérieur), calculé exactement. */
export function applyRate(base: Cents, value: Rate): Cents {
  return centsFromBigInt(roundHalfUp(BigInt(base) * BigInt(value), BigInt(RATE_SCALE)));
}

/** Somme exacte de montants. Lève `RangeError` si le total sort des entiers sûrs. */
export function sumCents(values: readonly Cents[]): Cents {
  return centsFromBigInt(values.reduce((total, value) => total + BigInt(value), 0n));
}
