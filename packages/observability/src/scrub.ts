/**
 * Removes personal and payroll data from Sentry data before it leaves the process:
 * `beforeSend` for errors, `beforeSendSpan` for traces (spans are streamed in SDK v11,
 * so `beforeSendTransaction` is never called). Used by the API and the web app.
 */
import type { Event, StreamedSpanJSON } from '@sentry/core';

export const FILTERED = '[Filtered]';

// Words that make a key sensitive on their own. Keys are split into words first
// (netPay -> net, pay; payroll.grossPay -> payroll, gross, pay; filter[net] -> filter, net),
// so short words match exactly and never inside longer ones (network, payload, prime time).
const SENSITIVE_WORDS = new Set([
  'nir',
  'ssn',
  'secu',
  'brut',
  'net',
  'gross',
  'pay',
  'prime',
  'rib',
  'body',
  'cookies',
]);
// Fragments that make a key sensitive anywhere in it (salaryCents, montant_brut, user_email…).
const KEY_FRAGMENTS = [
  'salaire',
  'salary',
  'salaries',
  'wage',
  'montant',
  'amount',
  'cents',
  'paie',
  'payslip',
  'remuneration',
  'cotisation',
  'imposable',
  'bonus',
  'securitesociale',
  'socialsecurity',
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

// "key=value" and "key: value" pairs inside strings: URLs, query strings, path segments,
// log messages, JSON or Python-style dicts. Only the key is matched, wherever it starts
// (after any character that cannot be part of a key), so a harmless pair can never hide
// a later sensitive one. Keys may be quoted (also with escaped quotes, as in JSON nested
// in a string), dotted, bracketed or percent-encoded.
const PAIR_KEY = /(?<![\w%.[\]-])(\\*)(["']?)([\w%.[\]-]+)\1\2\s*[=:]\s*/g;
// A quoted sensitive value is dropped up to its closing quote, skipping escaped quotes.
const QUOTED_VALUE = /^(["'])(?:(?!\1)[^\\]|\\[\s\S])*(?:\1|$)/;
// A value quoted with escaped quotes (\"…\") is dropped up to the matching escaped quote.
const ESCAPED_QUOTED_VALUE = /^(\\+)(["'])[\s\S]*?(?:\1\2|$)/;
// An unquoted sensitive value is dropped up to the next pair separator, across "/" and "?"
// (fail closed), keeping decimals and digit groups together: "1950,50", "2 345,67".
const UNQUOTED_VALUE = /^(?:[^&;,#\s})\]|"']|,(?=\d))*(?:[^\S\n]+\d(?:[\d.]|,(?=\d))*)*/;
const EMAIL = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
// French social security number (NIR): sex, year, month, department (incl. 2A/2B), commune, order, optional key.
const NIR = /\b[1-478]\s?\d{2}\s?\d{2}\s?(?:\d{2}|2[AB])\s?\d{3}\s?\d{3}(?:\s?\d{2})?\b/gi;
// Euro amounts written in free text: "1 234,56 €", "2500.00 EUR".
const EURO_AMOUNT = /\d[\d\s.,]*\s?(?:€|EUR\b)/gi;

/** Splits a key into lowercase words: "payroll.grossPay" -> ["payroll", "gross", "pay"]. */
function keyWords(key: string): string[] {
  return key
    .replace(/([a-z0-9])([A-Z])/g, '$1 $2')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

function isSensitiveKey(key: string): boolean {
  const words = keyWords(key);
  const joined = words.join('');
  return (
    words.some((word) => SENSITIVE_WORDS.has(word)) ||
    KEY_FRAGMENTS.some((part) => joined.includes(part))
  );
}

/** Length of a [...] or {...} value, nesting included; the rest of the text if unbalanced. */
function bracketedLength(text: string): number {
  let depth = 0;
  let quote: string | undefined;
  for (let index = 0; index < text.length; index++) {
    const char = text[index];
    if (char === '\\') {
      index++; // an escaped character never opens, closes or quotes anything
    } else if (quote !== undefined) {
      if (char === quote) quote = undefined;
    } else if (char === '"' || char === "'") {
      quote = char;
    } else if (char === '[' || char === '{') {
      depth++;
    } else if (char === ']' || char === '}') {
      depth--;
      if (depth === 0) return index + 1;
    }
  }
  return text.length; // unbalanced: drop everything that follows (fail closed)
}

/** Length of the sensitive value at the start of `rest`, to be replaced by FILTERED. */
function sensitiveValueLength(rest: string): number {
  const quoted = ESCAPED_QUOTED_VALUE.exec(rest) ?? QUOTED_VALUE.exec(rest);
  if (quoted) return quoted[0].length;
  if (rest.startsWith('[') || rest.startsWith('{')) return bracketedLength(rest);
  return UNQUOTED_VALUE.exec(rest)?.[0].length ?? 0;
}

/** Decodes percent-encoding (%73alary -> salary); undefined if malformed. */
function decode(text: string): string | undefined {
  try {
    return decodeURIComponent(text.replace(/\+/g, ' '));
  } catch {
    return undefined;
  }
}

/** Replaces the values of sensitive key=value and key: value pairs with FILTERED. */
function filterPairs(value: string): string {
  let result = '';
  let copiedUpTo = 0;
  for (const match of value.matchAll(PAIR_KEY)) {
    // Keys found inside a value already dropped are skipped.
    if (match.index < copiedUpTo) continue;
    const key = decode(match[3] ?? '');
    // Fail closed: a key that cannot be decoded cannot be checked either.
    if (key !== undefined && !isSensitiveKey(key)) continue;
    const valueStart = match.index + match[0].length;
    result += value.slice(copiedUpTo, valueStart) + FILTERED;
    copiedUpTo = valueStart + sensitiveValueLength(value.slice(valueStart));
  }
  return result + value.slice(copiedUpTo);
}

function maskText(value: string): string {
  return filterPairs(value)
    .replace(EMAIL, '[email]')
    .replace(NIR, '[nir]')
    .replace(EURO_AMOUNT, '[montant]');
}

/** Decodes each valid run of %XX sequences, leaving malformed ones (a lone "5%") as they are. */
function decodeRuns(text: string): string {
  return text.replace(/(?:%[0-9a-f]{2})+/gi, (run) => decode(run) ?? run);
}

/**
 * Filters sensitive pairs, then masks emails, NIRs and euro amounts in a string. A
 * percent-encoded string (net%3D1950, jean%40exemple.fr) is also checked once decoded,
 * and sent decoded and masked when that reveals something to mask.
 */
export function scrubString(value: string): string {
  if (value.includes('%')) {
    const decoded = decodeRuns(value);
    if (decoded !== value) {
      const masked = maskText(decoded);
      if (masked !== decoded) return masked;
    }
  }
  return maskText(value);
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
  // Only the id is kept, and it is masked too in case a producer put an email or a NIR there.
  const id = event.user?.id;
  if (event.user)
    scrubbed.user = id === undefined ? {} : { id: typeof id === 'string' ? scrubString(id) : id };
  return scrubbed;
}

/** Scrubs a streamed span: its name, its attributes and its links' attributes. */
export function scrubSpan(span: StreamedSpanJSON): StreamedSpanJSON {
  return {
    ...span,
    name: scrubString(span.name),
    attributes: scrubValue(span.attributes) as StreamedSpanJSON['attributes'],
    ...(span.links && { links: scrubValue(span.links) as StreamedSpanJSON['links'] }),
  };
}
