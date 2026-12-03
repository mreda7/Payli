/**
 * Removes personal and payroll data from Sentry data before it leaves the process:
 * `beforeSend` for errors, `beforeSendSpan` for traces (spans are streamed in SDK v11,
 * so `beforeSendTransaction` is never called). Used by the API and the web app.
 */
import type { Event, StreamedSpanJSON } from '@sentry/core';

export const FILTERED = '[Filtered]';

// Keys matched exactly, once lowercased with separators removed (too short to match inside other keys).
const EXACT_KEYS = new Set(['nir', 'ssn', 'brut', 'net', 'gross', 'body', 'cookies']);
// Keys matched anywhere in the normalized key (salaryCents, montant_brut, user_email, x-auth-token…).
const KEY_FRAGMENTS = [
  'salaire',
  'salary',
  'montant',
  'amount',
  'cents',
  'paie',
  'payslip',
  'remuneration',
  'mail',
  'password',
  'motdepasse',
  'iban',
  'token',
  'secret',
  'cookie',
  'authorization',
  'apikey',
];

// key=value pairs in URLs, query strings, path segments or messages: filtered by name,
// like object keys, since their values carry no marker a pattern could catch. Only the
// name is matched, so a harmless value can never hide a later pair (page=2?net=1950).
const PARAM_NAME = /(^|[?&;/\s])([^=&;#?/\s]+)=/g;
// A sensitive value is dropped up to the next pair separator, across "/" and "?" (fail closed).
const VALUE_END = /[&;#\s]/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// French social security number (NIR): sex, year, month, department (incl. 2A/2B), commune, order, optional key.
const NIR = /\b[1-478]\s?\d{2}\s?\d{2}\s?(?:\d{2}|2[AB])\s?\d{3}\s?\d{3}(?:\s?\d{2})?\b/gi;
// Euro amounts written in free text: "1 234,56 €", "2500.00 EUR".
const EURO_AMOUNT = /\d[\d\s.,]*\s?(?:€|EUR\b)/gi;

function isSensitiveKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return EXACT_KEYS.has(normalized) || KEY_FRAGMENTS.some((part) => normalized.includes(part));
}

/** Decodes a percent-encoded parameter name (%73alary → salary); undefined if malformed. */
function decodeName(name: string): string | undefined {
  try {
    return decodeURIComponent(name.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
}

/** Replaces the values of sensitive key=value pairs with FILTERED. */
function filterParams(value: string): string {
  let result = '';
  let copiedUpTo = 0;
  for (const match of value.matchAll(PARAM_NAME)) {
    const valueStart = match.index + match[0].length;
    // Names found inside a value already dropped are skipped.
    if (match.index < copiedUpTo) continue;
    const decoded = decodeName(match[2] ?? '');
    // Fail closed: a name that cannot be decoded cannot be checked either.
    if (decoded !== undefined && !isSensitiveKey(decoded)) continue;
    const length = value.slice(valueStart).search(VALUE_END);
    result += value.slice(copiedUpTo, valueStart) + FILTERED;
    copiedUpTo = length === -1 ? value.length : valueStart + length;
  }
  return result + value.slice(copiedUpTo);
}

/** Filters sensitive key=value pairs, then masks emails, NIRs and euro amounts in a string. */
export function scrubString(value: string): string {
  return filterParams(value)
    .replace(EMAIL, '[email]')
    .replace(NIR, '[nir]')
    .replace(EURO_AMOUNT, '[montant]');
}

/** Deep copy of `value` with sensitive keys replaced and strings masked. */
export function scrubValue(value: unknown, depth = 0): unknown {
  if (typeof value === 'string') return scrubString(value);
  if (value === null || typeof value !== 'object') return value;
  // Fail closed: a subtree too deep to inspect is dropped rather than sent unchecked.
  if (depth > 20) return FILTERED;
  if (Array.isArray(value)) return value.map((item) => scrubValue(item, depth + 1));
  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => [
      key,
      isSensitiveKey(key) ? FILTERED : scrubValue(item, depth + 1),
    ]),
  );
}

/**
 * Scrubs a whole Sentry event: request bodies, cookies and auth headers, user details
 * other than the id, then every remaining key and string.
 */
export function scrubEvent<T extends Event>(event: T): T {
  const scrubbed = scrubValue(event) as T;
  if (scrubbed.request && 'data' in scrubbed.request) scrubbed.request.data = FILTERED;
  if (event.user) scrubbed.user = event.user.id === undefined ? {} : { id: event.user.id };
  return scrubbed;
}

/** Scrubs a streamed span: its name and its attributes (request headers, URLs, custom data). */
export function scrubSpan(span: StreamedSpanJSON): StreamedSpanJSON {
  return {
    ...span,
    name: scrubString(span.name),
    attributes: scrubValue(span.attributes) as StreamedSpanJSON['attributes'],
  };
}
