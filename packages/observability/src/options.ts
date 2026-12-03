/**
 * Sentry options shared by the API (Node) and the web app (Next.js server and browser).
 * Without a DSN, Sentry stays off: local dev, unit tests and E2E send nothing.
 */
import { getIsolationScope, type Event } from '@sentry/core';

import { scrubEvent, scrubSpan } from './scrub.ts';

export interface SentryEnv {
  dsn?: string | undefined;
  environment?: string | undefined;
  release?: string | undefined;
  /** Share of traces kept, from 0 to 1 (`SENTRY_TRACES_SAMPLE_RATE`). Defaults to 0. */
  tracesSampleRate?: string | undefined;
}

/** Throws unless the DSN points to Sentry's EU data region (ingest.de.sentry.io). */
export function assertEuDsn(dsn: string): void {
  const host = new URL(dsn).hostname;
  if (!host.endsWith('.ingest.de.sentry.io')) {
    throw new Error(`Sentry DSN must use the EU data region (*.ingest.de.sentry.io), got ${host}`);
  }
}

/** Parses a sample rate between 0 and 1; anything else is rejected. */
export function parseSampleRate(raw: string | undefined): number {
  if (raw === undefined || raw.trim() === '') return 0;
  const rate = Number(raw);
  if (!Number.isFinite(rate) || rate < 0 || rate > 1) {
    throw new Error(`SENTRY_TRACES_SAMPLE_RATE must be between 0 and 1, got "${raw}"`);
  }
  return rate;
}

/** Common `init()` options, or `undefined` when no DSN is configured. */
export function sentryOptions(env: SentryEnv) {
  if (!env.dsn) return undefined;
  assertEuDsn(env.dsn);
  return {
    dsn: env.dsn,
    environment: env.environment || 'development',
    release: env.release || undefined,
    tracesSampleRate: parseSampleRate(env.tracesSampleRate),
    sendDefaultPii: false,
    // Explicit, so that spans always go through beforeSendSpan even if the SDK default changes.
    traceLifecycle: 'stream' as const,
    beforeSend: <T extends Event>(event: T) => scrubEvent(event),
    beforeSendSpan: scrubSpan,
  };
}

/**
 * Matches URLs on the origin of `url` only, for `tracePropagationTargets`. Sentry matches
 * plain strings as substrings, so https://api.payli.fr would also match
 * https://api.payli.fr.evil.test and leak trace headers there.
 */
export function originPattern(url: string): RegExp {
  const origin = new URL(url).origin.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`^${origin}(?:[/?#]|$)`);
}

/** Tags every event of the current request with the tenant, to filter issues by company. */
export function tagCompany(companyId: string): void {
  getIsolationScope().setTag('companyId', companyId);
}
