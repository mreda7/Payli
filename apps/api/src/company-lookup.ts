/**
 * Company lookup behind `GET /company/lookup` (M1-US1): searches the public company directory
 * (DINUM "Recherche d'entreprises", https://recherche-entreprises.api.gouv.fr/docs/) by name,
 * SIREN or SIRET, to prefill onboarding. The browser never calls the directory itself.
 *
 * The directory is free, keyless and limited to about 7 requests per second and per IP, so
 * answers are cached for 10 minutes per normalized query and each user may search 20 times a
 * minute. Any upstream failure becomes `503 LOOKUP_UNAVAILABLE`, never a 500.
 *
 * The searched text may be the name of a person (sole traders): it is never logged, and only
 * the upstream duration and status reach Sentry.
 */
import {
  CompanyLookupResultSchema,
  MAX_IDCC_LIST,
  type CompanyLookupResult,
} from '@payli/contracts';
import * as Sentry from '@sentry/node';
import { z } from 'zod';

import { ApiError } from './errors.ts';

export const DEFAULT_COMPANY_LOOKUP_BASE_URL = 'https://recherche-entreprises.api.gouv.fr';

export interface CompanyLookupConfig {
  /** Directory URL. Defaults to `COMPANY_LOOKUP_BASE_URL`, else the DINUM API. */
  baseUrl?: string | undefined;
  fetch?: typeof fetch;
  /** Upstream timeout. 3 s by default. */
  timeoutMs?: number;
  /** How long an answer stays cached. 10 min by default. */
  cacheTtlMs?: number;
  /** Cached queries kept at most, the least recently used dropped first. 500 by default. */
  cacheMaxEntries?: number;
  /** Searches allowed per user and per minute. 20 by default. */
  maxPerMinute?: number;
  now?: () => number;
}

export interface CompanyLookup {
  /** Searches the directory for `userId`; `q` is already trimmed and 3 to 100 characters. */
  search: (userId: string, q: string) => Promise<CompanyLookupResult[]>;
}

/** What a query searches: a SIREN, a SIRET or a name. */
export type LookupQuery =
  | { kind: 'siren'; term: string }
  | { kind: 'siret'; term: string }
  | { kind: 'name'; term: string };

/** Digits and spaces only: 9 digits search a SIREN, 14 a SIRET; anything else is a name. */
export function parseLookupQuery(q: string): LookupQuery {
  if (/^[\d\s]+$/.test(q)) {
    const digits = q.replace(/\s/g, '');
    if (digits.length === 9) return { kind: 'siren', term: digits };
    if (digits.length === 14) return { kind: 'siret', term: digits };
  }
  return { kind: 'name', term: q.replace(/\s+/g, ' ') };
}

type Raw = Record<string, unknown>;

const UpstreamResponseSchema = z.object({ results: z.array(z.unknown()) });

/** Values the directory puts in place of the fields of a non-public company. */
const NON_PUBLIC = /NON-DIFFUSIBLE/i;
const APE_CODE = /^\d{4}[A-Z]$/;
const IDCC = /^\d{4}$/;
/** Words left in lowercase inside an address or a city name, unless they come first. */
const SMALL_WORDS = new Set([
  'à',
  'au',
  'aux',
  'de',
  'des',
  'du',
  'en',
  'et',
  'la',
  'le',
  'les',
  'sous',
  'sur',
]);

function isRecord(value: unknown): value is Raw {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A trimmed, non-empty, public string; null otherwise. */
function text(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.trim();
  return trimmed === '' || NON_PUBLIC.test(trimmed) ? null : trimmed;
}

function capitalize(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

/** "DE LA MARNE" → "de la Marne", "MARCQ-EN-BARŒUL" → "Marcq-en-Barœul", "D'ALSACE" → "d'Alsace". */
export function titleCase(value: string, { capitalizeFirst = true } = {}): string {
  let first = capitalizeFirst;
  return value
    .toLowerCase()
    .split(/(\s+|-)/)
    .map((part) => {
      if (part.trim() === '' || part === '-') return part;
      const isFirst = first;
      first = false;
      const elided = /^([dl])'(.+)$/.exec(part);
      if (elided)
        return `${isFirst ? capitalize(elided[1] ?? '') : (elided[1] ?? '')}'${capitalize(elided[2] ?? '')}`;
      return !isFirst && SMALL_WORDS.has(part) ? part : capitalize(part);
    })
    .join('');
}

/** "39", "B", "RUE", "PASTEUR" → "39 b rue Pasteur"; null when nothing is known. */
function addressLine(establishment: Raw): string | null {
  const parts = [
    text(establishment['numero_voie']),
    text(establishment['indice_repetition'])?.toLowerCase(),
    text(establishment['type_voie'])?.toLowerCase(),
  ];
  const street = text(establishment['libelle_voie']);
  const line = [...parts, street && titleCase(street, { capitalizeFirst: false })]
    .filter(Boolean)
    .join(' ');
  return line === '' ? null : line;
}

/**
 * The street part of the combined `adresse`, the only address that `matching_etablissements`
 * carry: "344 AVENUE DE LA MARNE 59700 MARCQ-EN-BARŒUL" → "344 Avenue de la Marne".
 */
function combinedAddressLine(establishment: Raw): string | null {
  const address = text(establishment['adresse']);
  if (address === null) return null;
  const postalCode = text(establishment['code_postal']);
  const end = postalCode === null ? -1 : address.lastIndexOf(` ${postalCode}`);
  const street = (end > 0 ? address.slice(0, end) : address).trim();
  return street === '' ? null : titleCase(street);
}

/** Active, unless the directory says otherwise (`etat_administratif` other than `A`). */
function isActive(record: Raw): boolean {
  return (record['etat_administratif'] ?? 'A') === 'A';
}

/** A directory result as the contract, before validation; null for a closed establishment. */
function toCandidate(raw: Raw, query: LookupQuery): unknown {
  const matching = Array.isArray(raw['matching_etablissements'])
    ? raw['matching_etablissements'].filter(isRecord)
    : [];
  // A SIRET search returns the establishment of that SIRET, not necessarily the head office.
  const establishment =
    query.kind === 'siret' ? matching.find((item) => item['siret'] === query.term) : raw['siege'];
  if (!isRecord(establishment)) return { siret: null };
  if (!isActive(establishment)) return null;
  // The structured address of the head office, when it is the establishment found.
  const siege = raw['siege'];
  const addressSource =
    isRecord(siege) && siege['siret'] === establishment['siret'] ? siege : establishment;

  const partial =
    raw['statut_diffusion'] !== 'O' ||
    (establishment['statut_diffusion_etablissement'] ?? 'O') !== 'O';
  const apeCode = text(raw['activite_principale'])?.replace('.', '').toUpperCase() ?? null;
  const city = text(establishment['libelle_commune']);
  const idcc = establishment['liste_idcc'];
  return {
    siren: text(raw['siren']),
    siret: text(establishment['siret']),
    legalName: text(raw['nom_raison_sociale']) ?? text(raw['nom_complet']),
    // Codes outside NAF rev. 2 (very old companies) are left for the user to fill in.
    apeCode: apeCode !== null && APE_CODE.test(apeCode) ? apeCode : null,
    apeLabel: text(raw['libelle_activite_principale']),
    // The street address of a non-public company is not published.
    addressLine1: partial
      ? null
      : (addressLine(addressSource) ?? combinedAddressLine(establishment)),
    postalCode: text(establishment['code_postal']),
    city: city && titleCase(city),
    // Capped to the contract limit: a longer list would drop the whole result.
    idccList: Array.isArray(idcc)
      ? idcc
          .filter((item): item is string => typeof item === 'string' && IDCC.test(item))
          .slice(0, MAX_IDCC_LIST)
      : [],
    isHeadOffice: establishment['est_siege'] === true,
    employeeRange: text(establishment['tranche_effectif_salarie']),
    partial,
  } satisfies Record<keyof CompanyLookupResult, unknown>;
}

/** Validates each result: one that breaks the contract is dropped and logged, not fatal. */
function toResults(rawResults: unknown[], query: LookupQuery): CompanyLookupResult[] {
  const results: CompanyLookupResult[] = [];
  for (const raw of rawResults) {
    // A SIREN or SIRET search ignores `etat_administratif=A` upstream: closed ones go here.
    if (isRecord(raw) && !isActive(raw)) continue;
    const candidate = isRecord(raw) ? toCandidate(raw, query) : raw;
    if (candidate === null) continue;
    const parsed = CompanyLookupResultSchema.safeParse(candidate);
    if (parsed.success) {
      results.push(parsed.data);
    } else {
      // Paths and codes only: the values may hold the name of a person.
      const issues = parsed.error.issues.map(({ path, code }) => `${path.join('.')}:${code}`);
      console.warn('Company lookup: upstream result dropped', issues);
    }
  }
  return results;
}

/** A Map that keeps answers for `ttlMs` and drops the least recently used past `maxEntries`. */
class LruCache<V> {
  readonly #entries = new Map<string, { value: V; expiresAt: number }>();
  readonly ttlMs: number;
  readonly maxEntries: number;
  readonly now: () => number;

  // No parameter properties: Node runs this file with type stripping only.
  constructor(ttlMs: number, maxEntries: number, now: () => number) {
    this.ttlMs = ttlMs;
    this.maxEntries = maxEntries;
    this.now = now;
  }

  get(key: string): V | undefined {
    const entry = this.#entries.get(key);
    if (!entry) return undefined;
    this.#entries.delete(key);
    if (entry.expiresAt <= this.now()) return undefined;
    this.#entries.set(key, entry); // most recently used last
    return entry.value;
  }

  set(key: string, value: V): void {
    this.#entries.delete(key);
    this.#entries.set(key, { value, expiresAt: this.now() + this.ttlMs });
    for (const oldest of this.#entries.keys()) {
      if (this.#entries.size <= this.maxEntries) break;
      this.#entries.delete(oldest);
    }
  }
}

const WINDOW_MS = 60_000;

/** Fixed one-minute window per user. */
class RateLimiter {
  readonly #windows = new Map<string, { startedAt: number; count: number }>();
  readonly max: number;
  readonly now: () => number;

  constructor(max: number, now: () => number) {
    this.max = max;
    this.now = now;
  }

  /** Counts a request; false once the user is over the limit for the current minute. */
  allow(userId: string): boolean {
    const now = this.now();
    if (this.#windows.size > 10_000) {
      for (const [id, window] of this.#windows) {
        if (now - window.startedAt >= WINDOW_MS) this.#windows.delete(id);
      }
    }
    let window = this.#windows.get(userId);
    if (!window || now - window.startedAt >= WINDOW_MS) {
      window = { startedAt: now, count: 0 };
      this.#windows.set(userId, window);
    }
    window.count += 1;
    return window.count <= this.max;
  }
}

function unavailable(cause: unknown): ApiError {
  return new ApiError(503, 'LOOKUP_UNAVAILABLE', "Recherche d'entreprises indisponible", {
    cause,
  });
}

export function createCompanyLookup({
  baseUrl = process.env['COMPANY_LOOKUP_BASE_URL'] || DEFAULT_COMPANY_LOOKUP_BASE_URL,
  fetch: fetchImpl = fetch,
  timeoutMs = 3_000,
  cacheTtlMs = 10 * 60_000,
  cacheMaxEntries = 500,
  maxPerMinute = 20,
  now = Date.now,
}: CompanyLookupConfig = {}): CompanyLookup {
  const cache = new LruCache<CompanyLookupResult[]>(cacheTtlMs, cacheMaxEntries, now);
  const limiter = new RateLimiter(maxPerMinute, now);
  const searchUrl = `${baseUrl.replace(/\/+$/, '')}/search`;

  /** Calls the directory: its raw results, or a 503 on any failure. */
  async function fetchResults(query: LookupQuery): Promise<unknown[]> {
    const url = new URL(searchUrl);
    url.search = new URLSearchParams({
      q: query.term,
      etat_administratif: 'A',
      per_page: '8',
      minimal: 'true',
      include: 'siege,matching_etablissements',
    }).toString();
    // The span carries the duration and status; its attributes never include the query.
    return Sentry.startSpan({ name: 'GET company directory', op: 'http.client' }, async (span) => {
      let response: Response;
      try {
        response = await fetchImpl(url, {
          headers: { accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (cause) {
        throw unavailable(cause);
      }
      span.setAttribute('http.response.status_code', response.status);
      if (!response.ok)
        throw unavailable(new Error(`Directory answered ${String(response.status)}`));
      const body = UpstreamResponseSchema.safeParse(await response.json().catch(() => null));
      if (!body.success) throw unavailable(body.error);
      return body.data.results;
    });
  }

  return {
    async search(userId, q) {
      if (!limiter.allow(userId)) {
        throw new ApiError(
          429,
          'TOO_MANY_REQUESTS',
          'Trop de recherches. Réessaie dans une minute.',
        );
      }
      const query = parseLookupQuery(q);
      const key = `${query.kind}:${query.term.toLowerCase()}`;
      const cached = cache.get(key);
      if (cached) return cached;
      const results = toResults(await fetchResults(query), query);
      cache.set(key, results);
      return results;
    },
  };
}
