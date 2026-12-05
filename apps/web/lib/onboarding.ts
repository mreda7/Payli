/**
 * Company onboarding (M1-US1): form values and prefill from a directory result
 * (`GET /company/lookup`). Pure functions, tested in `onboarding.test.ts`.
 */
import { COMPANY_LOOKUP_QUERY_MIN_LENGTH, type CompanyLookupResult } from '@payli/contracts';

/** The onboarding form as typed, before parsing with `CompanyInputSchema`. */
export interface OnboardingFormValues {
  legalName: string;
  siret: string;
  apeCode: string;
  addressLine1: string;
  addressLine2: string;
  postalCode: string;
  city: string;
  idcc: string;
  /** AT/MP rate typed in percent, such as "1,30". */
  atMpRate: string;
  /** First day of a month, "YYYY-MM-01". */
  firstPayrollDate: string;
}
export type OnboardingField = keyof OnboardingFormValues;

export const EMPTY_ONBOARDING_VALUES: OnboardingFormValues = {
  legalName: '',
  siret: '',
  apeCode: '',
  addressLine1: '',
  addressLine2: '',
  postalCode: '',
  city: '',
  idcc: '',
  atMpRate: '',
  firstPayrollDate: '',
};

/** At most this many suggestions are listed. */
export const MAX_LOOKUP_SUGGESTIONS = 8;

/** Delay after the last keystroke before searching. */
export const LOOKUP_DEBOUNCE_MS = 300;

/** True when the query is long enough to search (`CompanyLookupQuerySchema`). */
export function isSearchableQuery(query: string): boolean {
  return query.trim().length >= COMPANY_LOOKUP_QUERY_MIN_LENGTH;
}

/** `73282932000074` → `732 829 320 00074`. */
export function formatSiret(siret: string): string {
  return `${siret.slice(0, 3)} ${siret.slice(3, 6)} ${siret.slice(6, 9)} ${siret.slice(9)}`;
}

function fold(char: string): string {
  return char.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase();
}

/**
 * Splits `text` around the first case- and accent-insensitive match of `query`, to show the typed
 * part in bold. Null when nothing matches.
 */
export function splitMatch(
  text: string,
  query: string,
): { before: string; match: string; after: string } | null {
  const needle = Array.from(query.trim()).map(fold).join('');
  if (needle === '') return null;
  const chars = Array.from(text);
  let haystack = '';
  // Index in `chars` of each character of `haystack` (folding can change the length).
  const origin: number[] = [];
  chars.forEach((char, index) => {
    const folded = fold(char);
    for (let i = 0; i < folded.length; i += 1) origin.push(index);
    haystack += folded;
  });
  const found = haystack.indexOf(needle);
  const first = origin[found];
  const last = origin[found + needle.length - 1];
  if (found === -1 || first === undefined || last === undefined) return null;
  return {
    before: chars.slice(0, first).join(''),
    match: chars.slice(first, last + 1).join(''),
    after: chars.slice(last + 1).join(''),
  };
}

/** Form fields a directory result can fill. AT/MP rate and first payroll date never are. */
const PREFILLABLE = [
  'legalName',
  'siret',
  'apeCode',
  'addressLine1',
  'postalCode',
  'city',
  'idcc',
] as const satisfies readonly OnboardingField[];

/** True when the user already typed or got a value that a new result could overwrite. */
export function hasPrefillableValues(values: OnboardingFormValues): boolean {
  return PREFILLABLE.some((field) => values[field] !== '');
}

function valuesFromResult(
  result: CompanyLookupResult,
): Record<(typeof PREFILLABLE)[number], string> {
  const [onlyIdcc] = result.idccList;
  return {
    legalName: result.legalName ?? '',
    siret: result.siret,
    apeCode: result.apeCode ?? '',
    addressLine1: result.addressLine1 ?? '',
    postalCode: result.postalCode ?? '',
    city: result.city ?? '',
    // Several agreements: the user picks one among `idccChoices`.
    idcc: result.idccList.length === 1 && onlyIdcc ? onlyIdcc : '',
  };
}

export interface PrefillResult {
  values: OnboardingFormValues;
  /** Fields whose value now comes from the directory. */
  prefilled: Set<OnboardingField>;
  /** Agreements to choose from when the establishment declares several. */
  idccChoices: string[];
  isPartial: boolean;
}

/**
 * Fills the form from a directory result. By default only empty fields are filled; with
 * `replace`, every prefillable field takes the result's value (empty when the result has none,
 * so nothing of a previous company is left).
 */
export function prefillFromLookup(
  values: OnboardingFormValues,
  prefilled: ReadonlySet<OnboardingField>,
  result: CompanyLookupResult,
  { replace = false }: { replace?: boolean } = {},
): PrefillResult {
  const next = { ...values };
  const nextPrefilled = new Set(replace ? [] : prefilled);
  const fromResult = valuesFromResult(result);
  for (const field of PREFILLABLE) {
    if (!replace && values[field] !== '') continue;
    next[field] = fromResult[field];
    if (fromResult[field] === '') nextPrefilled.delete(field);
    else nextPrefilled.add(field);
  }
  return {
    values: next,
    prefilled: nextPrefilled,
    idccChoices: result.idccList.length > 1 ? result.idccList : [],
    isPartial: result.partial,
  };
}
