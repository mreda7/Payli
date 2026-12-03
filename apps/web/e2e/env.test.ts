import { describe, expect, it } from 'vitest';

import { parseE2eDatabaseUrl } from './env';

const base = 'postgres://payli:payli@localhost:5432';

describe('parseE2eDatabaseUrl', () => {
  it.each([
    [`${base}/payli_e2e`, 'payli_e2e'],
    [`${base}/payli_e2e?sslmode=require`, 'payli_e2e'],
    [`${base}/ci_run_42_e2e?application_name=e2e`, 'ci_run_42_e2e'],
    [`${base}/${'a'.repeat(59)}_e2e`, `${'a'.repeat(59)}_e2e`], // 63 caractères : limite
  ])('accepte %s', (url, name) => {
    expect(parseE2eDatabaseUrl(url)).toBe(name);
  });

  it.each([
    [`${base}/payli`, /_e2e/],
    [`${base}/e2e`, /_e2e/],
    [`${base}/Payli_e2e`, /minuscules/],
    [`${base}/payli_e2e_backup`, /_e2e/],
    [`${base}/payli-e2e`, /_e2e/],
    [`${base}/payli_e2e?database=payli`, /paramètre « database »/],
    [`${base}/payli_e2e?dbname=payli`, /paramètre « dbname »/],
    [`${base}/1payli_e2e`, /commence par une lettre/],
    [`${base}/${'a'.repeat(60)}_e2e`, /63 caractères/],
  ])('refuse %s', (url, message) => {
    expect(() => parseE2eDatabaseUrl(url)).toThrow(message);
  });
});
