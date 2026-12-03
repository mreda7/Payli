/**
 * Removes personal and payroll data from Sentry data before it leaves the process:
 * `beforeSend` for errors, `beforeSendSpan` for traces (spans are streamed in SDK v11,
 * so `beforeSendTransaction` is never called). Used by the API and the web app.
 *
 * Two layers:
 * 1. Allowlist at the boundary: request data, headers, contexts, breadcrumbs and span
 *    attributes keep only known-safe fields, and query strings are dropped whole.
 *    Anything not listed is not sent, whatever its format.
 * 2. Best-effort masking of the free text that remains (error messages, span names):
 *    sensitive keys, key=value pairs, emails, NIRs and euro amounts. It is a safety net:
 *    the primary control is that payroll data is never put in messages or logs.
 */
import type {
  Breadcrumb,
  Contexts,
  Event,
  Exception,
  StackFrame,
  StreamedSpanJSON,
  TraceContext,
} from '@sentry/core';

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
// A URL query string, dropped whole whatever it holds (key=value pairs or a bare value):
// a "?" right after a non-space character (or at the start), up to the next whitespace,
// fragment or quote. A question mark in prose ("Pourquoi ?", "why? because") is kept.
const QUERY_STRING = /(^|\S)\?[^\s#"'<>]+/g;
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
  return filterPairs(value.replace(QUERY_STRING, `$1?${FILTERED}`))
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
  // Drop raw query strings before decoding: a decoded space, `#` or quote would end them early.
  const raw = value.replace(QUERY_STRING, `$1?${FILTERED}`);
  if (raw.includes('%')) {
    const decoded = decodeRuns(raw);
    if (decoded !== raw) {
      const masked = maskText(decoded);
      if (masked !== decoded) return masked;
    }
  }
  return maskText(raw);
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

// Request headers that carry no personal data. Everything else (cookies, authorization,
// forwarded IPs, custom headers…) is dropped.
const SAFE_HEADERS = new Set(['accept', 'content-length', 'content-type', 'user-agent']);
// Contexts the SDKs set that describe the runtime, not the user, with the fields kept.
// Other contexts and fields are dropped.
const SAFE_CONTEXT_FIELDS: Record<string, readonly string[]> = {
  app: ['app_memory', 'app_start_time'],
  browser: ['name', 'version'],
  cloud_resource: ['cloud.platform', 'cloud.provider', 'cloud.region'],
  culture: ['locale', 'timezone'],
  device: ['arch', 'family', 'free_memory', 'memory_size', 'model', 'processor_count'],
  os: ['build', 'kernel_version', 'name', 'version'],
  response: ['status_code'],
  runtime: ['name', 'version'],
};
// Trace context fields kept; its span data goes through the span attribute allowlist.
const SAFE_TRACE_FIELDS = ['op', 'origin', 'parent_span_id', 'span_id', 'status', 'trace_id'];
// Tags kept: ours (companyId) and the ones the SDKs set. Custom tags are dropped.
const SAFE_TAGS = new Set([
  'companyId',
  'handled',
  'level',
  'mechanism',
  'runtime',
  'runtime.name',
  'transaction',
  'url',
]);
// Breadcrumb data fields kept: method, status and URLs (masked, query strings dropped).
const SAFE_BREADCRUMB_DATA = new Set(['from', 'method', 'status_code', 'to', 'url']);
// Stack frame fields kept: location and source code. Local variables are dropped.
const SAFE_FRAME_FIELDS = [
  'abs_path',
  'addr_mode',
  'colno',
  'context_line',
  'debug_id',
  'filename',
  'function',
  'in_app',
  'instruction_addr',
  'lineno',
  'module',
  'platform',
  'post_context',
  'pre_context',
];
// After `beforeSend`, the SDK reads only `sdkProcessingMetadata.dynamicSamplingContext`, sent as
// the envelope's `trace` header.
const SAFE_SAMPLING_FIELDS = new Set([
  'environment',
  'org_id',
  'public_key',
  'release',
  'sample_rand',
  'sample_rate',
  'sampled',
  'trace_id',
  'transaction',
]);

// Event fields copied as they are: ids, timing, severity and SDK metadata, no user data.
const SAFE_EVENT_FIELDS = [
  'debug_meta',
  'dist',
  'environment',
  'event_id',
  'level',
  'logger',
  'modules',
  'platform',
  'release',
  'sdk',
  'server_name',
  'start_timestamp',
  'timestamp',
  'transaction_info',
  'type',
];
// Span attributes kept, by exact key or prefix. Everything else, including custom
// attributes and request or response headers not listed, is dropped.
const SAFE_SPAN_ATTRIBUTES = new Set([
  'companyId',
  'http.method',
  'http.request.header.content-type',
  'http.request.header.user-agent',
  'http.request.method',
  'http.request.method_original',
  'http.response.header.content-type',
  'http.response.status_code',
  'http.route',
  'http.status_code',
  'user_agent.original',
]);
const SAFE_SPAN_ATTRIBUTE_PREFIXES = [
  'browser.',
  'db.collection.',
  'db.operation.',
  'db.system',
  'hono.',
  'network.',
  'next.',
  'otel.',
  'resource.',
  'sentry.',
  'server.',
  'ui.',
  'url.domain',
  'url.full',
  'url.path',
  'url.port',
  'url.scheme',
];

/** Keeps the allowed keys of `record`, with their values masked. */
function pick(
  record: Record<string, unknown> | undefined,
  isSafe: (key: string) => boolean,
): Record<string, unknown> | undefined {
  if (!record) return undefined;
  return Object.fromEntries(
    Object.entries(record)
      .filter(([key]) => isSafe(key))
      .map(([key, value]) => [key, scrubValue(value)]),
  );
}

/** Like `pick`, for metadata: only primitive values are kept, never nested objects. */
function pickPrimitives(
  record: Record<string, unknown> | undefined,
  isSafe: (key: string) => boolean,
): Record<string, unknown> | undefined {
  const picked = pick(record, isSafe);
  if (!picked) return undefined;
  return Object.fromEntries(
    Object.entries(picked).filter(([, value]) => value === null || typeof value !== 'object'),
  );
}

function isSafeSpanAttribute(key: string): boolean {
  return (
    SAFE_SPAN_ATTRIBUTES.has(key) ||
    (SAFE_SPAN_ATTRIBUTE_PREFIXES.some((prefix) => key.startsWith(prefix)) && !isSensitiveKey(key))
  );
}

function safeBreadcrumb(breadcrumb: Breadcrumb): Breadcrumb {
  const { type, category, level, timestamp, message, data } = breadcrumb;
  return {
    ...(type !== undefined && { type }),
    ...(category !== undefined && { category }),
    ...(level !== undefined && { level }),
    ...(timestamp !== undefined && { timestamp }),
    ...(message !== undefined && { message: scrubString(message) }),
    ...(data && { data: pickPrimitives(data, (key) => SAFE_BREADCRUMB_DATA.has(key)) }),
  };
}

function safeContexts(contexts: Contexts): Contexts {
  const safe: Contexts = {};
  for (const [name, fields] of Object.entries(SAFE_CONTEXT_FIELDS)) {
    const context = contexts[name];
    if (context) safe[name] = pickPrimitives(context, (key) => fields.includes(key)) ?? {};
  }
  const trace = contexts.trace;
  if (trace) {
    safe.trace = {
      ...(pickPrimitives(trace, (key) => SAFE_TRACE_FIELDS.includes(key)) as TraceContext),
      ...(trace.data && { data: pick(trace.data, isSafeSpanAttribute) }),
    };
  }
  return safe;
}

function safeException(exception: Exception): Exception {
  const { type, value, module, mechanism, stacktrace } = exception;
  return {
    ...(type !== undefined && { type }),
    ...(value !== undefined && { value: scrubString(value) }),
    ...(module !== undefined && { module }),
    // Mechanism: how the error was caught; its free-form `data` is dropped.
    ...(mechanism && { mechanism: { type: mechanism.type, handled: mechanism.handled } }),
    ...(stacktrace?.frames && {
      stacktrace: {
        frames: stacktrace.frames.map(
          (frame) =>
            pick(frame as Record<string, unknown>, (key) =>
              SAFE_FRAME_FIELDS.includes(key),
            ) as StackFrame,
        ),
      },
    }),
  };
}

/**
 * Scrubs a whole Sentry event by allowlist: only listed fields are sent, and only their
 * listed members. `extra`, `spans`, `threads`, `measurements` and any unlisted field are
 * dropped. Free text that remains (messages, exception values, URLs) is masked.
 */
export function scrubEvent<T extends Event>(event: T): T {
  const scrubbed = {} as T;
  const copied = scrubbed as Record<string, unknown>;
  for (const field of SAFE_EVENT_FIELDS) {
    if (field in event) copied[field] = (event as Record<string, unknown>)[field];
  }
  const { message, logentry, transaction, fingerprint, exception, tags } = event;
  const { request, contexts, breadcrumbs, user } = event;

  if (message !== undefined) scrubbed.message = scrubString(message);
  // Message parameters are free-form values: only the template is kept.
  if (logentry?.message !== undefined)
    scrubbed.logentry = { message: scrubString(logentry.message) };
  if (transaction !== undefined) scrubbed.transaction = scrubString(transaction);
  if (fingerprint) scrubbed.fingerprint = fingerprint.map(scrubString);
  const sampling = event.sdkProcessingMetadata?.['dynamicSamplingContext'];
  if (sampling) {
    scrubbed.sdkProcessingMetadata = {
      dynamicSamplingContext: pickPrimitives(sampling, (key) => SAFE_SAMPLING_FIELDS.has(key)),
    };
  }
  if (exception?.values) scrubbed.exception = { values: exception.values.map(safeException) };
  if (tags) scrubbed.tags = pickPrimitives(tags, (key) => SAFE_TAGS.has(key)) as T['tags'];
  if (request) {
    // URL without its query string; no body, cookies, query string or environment.
    scrubbed.request = {
      ...(request.method !== undefined && { method: request.method }),
      ...(request.url !== undefined && { url: scrubString(request.url) }),
      ...(request.headers && {
        headers: pickPrimitives(request.headers, (key) =>
          SAFE_HEADERS.has(key.toLowerCase()),
        ) as Record<string, string>,
      }),
    };
  }
  if (contexts) scrubbed.contexts = safeContexts(contexts);
  // Console breadcrumbs repeat log lines, whose arguments are free-form: dropped.
  if (breadcrumbs) {
    scrubbed.breadcrumbs = breadcrumbs
      .filter((breadcrumb) => breadcrumb.category !== 'console')
      .map(safeBreadcrumb);
  }
  // Only the id is kept, masked in case a producer put an email or a NIR there.
  if (user) {
    const id = user.id;
    scrubbed.user = id === undefined ? {} : { id: typeof id === 'string' ? scrubString(id) : id };
  }
  return scrubbed;
}

/** Scrubs a streamed span: allowlisted attributes only, name and values masked. */
export function scrubSpan(span: StreamedSpanJSON): StreamedSpanJSON {
  return {
    ...span,
    name: scrubString(span.name),
    attributes: pick(span.attributes, isSafeSpanAttribute) as StreamedSpanJSON['attributes'],
    ...(span.links && {
      links: span.links.map((link) => ({
        ...link,
        ...(link.attributes && {
          attributes: pick(link.attributes, isSafeSpanAttribute),
        }),
      })),
    }),
  };
}
