import type { Cents } from '@payli/contracts';

/**
 * Formate un montant en euros selon la locale (`1 234,56 €` en français).
 * Passe une chaîne décimale exacte à `Intl` : aucune division flottante.
 */
export function formatCents(amount: Cents, locale: string): string {
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(amount);
  const decimal = `${sign}${String((abs - (abs % 100)) / 100)}.${String(abs % 100).padStart(2, '0')}`;
  return new Intl.NumberFormat(locale, { style: 'currency', currency: 'EUR' }).format(
    decimal as `${number}`,
  );
}
