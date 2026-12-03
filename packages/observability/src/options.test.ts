import { getIsolationScope, type ErrorEvent } from '@sentry/core';
import { describe, expect, it } from 'vitest';

import {
  assertEuDsn,
  originPattern,
  parseSampleRate,
  sentryOptions,
  tagCompany,
} from './options.ts';
import { FILTERED, scrubSpan } from './scrub.ts';

const EU_DSN = 'https://key@o123.ingest.de.sentry.io/456';

describe('sentryOptions', () => {
  it('is undefined without a DSN, so Sentry stays off', () => {
    expect(sentryOptions({})).toBeUndefined();
    expect(sentryOptions({ dsn: '' })).toBeUndefined();
  });

  it('builds the options with PII off and the scrubber on both hooks', () => {
    const options = sentryOptions({
      dsn: EU_DSN,
      environment: 'production',
      release: 'abc123',
      tracesSampleRate: '0.2',
    });
    expect(options).toMatchObject({
      dsn: EU_DSN,
      environment: 'production',
      release: 'abc123',
      tracesSampleRate: 0.2,
      sendDefaultPii: false,
      traceLifecycle: 'stream',
    });
    const event: ErrorEvent = { type: undefined, extra: { nir: '185057800608436' } };
    expect(options?.beforeSend(event).extra).toBeUndefined();
    expect(options?.beforeSend({ type: undefined, message: 'nir=185057800608436' }).message).toBe(
      `nir=${FILTERED}`,
    );
    expect(options?.beforeSendSpan).toBe(scrubSpan);
  });

  it('defaults to the development environment, no release and no tracing', () => {
    expect(sentryOptions({ dsn: EU_DSN })).toMatchObject({
      environment: 'development',
      release: undefined,
      tracesSampleRate: 0,
    });
  });
});

describe('assertEuDsn', () => {
  it('accepts the EU region', () => {
    expect(() => {
      assertEuDsn(EU_DSN);
    }).not.toThrow();
  });

  it.each(['https://key@o123.ingest.sentry.io/456', 'https://key@o123.ingest.us.sentry.io/456'])(
    'rejects %s',
    (dsn) => {
      expect(() => {
        assertEuDsn(dsn);
      }).toThrow(/EU data region/);
    },
  );
});

describe('parseSampleRate', () => {
  it.each([
    [undefined, 0],
    ['', 0],
    ['0', 0],
    ['0.05', 0.05],
    ['1', 1],
  ])('parses %s', (raw, rate) => {
    expect(parseSampleRate(raw)).toBe(rate);
  });

  it.each(['-0.1', '1.5', 'abc', '10%'])('rejects %s', (raw) => {
    expect(() => parseSampleRate(raw)).toThrow(/between 0 and 1/);
  });
});

describe('tagCompany', () => {
  it('sets the companyId tag on the isolation scope', () => {
    tagCompany('c_42');
    expect(getIsolationScope().getScopeData().tags).toMatchObject({ companyId: 'c_42' });
  });
});

describe('originPattern', () => {
  const pattern = originPattern('https://api.payli.fr');

  it.each(['https://api.payli.fr', 'https://api.payli.fr/health', 'https://api.payli.fr?x=1'])(
    'matches %s',
    (url) => {
      expect(pattern.test(url)).toBe(true);
    },
  );

  it.each([
    'https://api.payli.fr.evil.test/health',
    'https://api.payli.fr:8443/health',
    'http://api.payli.fr/health',
    'https://evil.test/?next=https://api.payli.fr',
    'https://apixpayli.fr/health',
  ])('rejects %s', (url) => {
    expect(pattern.test(url)).toBe(false);
  });

  it('keeps the port of a local API', () => {
    expect(originPattern('http://localhost:3001').test('http://localhost:3001/health')).toBe(true);
    expect(originPattern('http://localhost:3001').test('http://localhost:30012/health')).toBe(
      false,
    );
  });
});
