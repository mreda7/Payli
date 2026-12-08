/**
 * `getRateSet(date)` on the 2026 reference the migrations seed (M3-US1-T3, M3-US1-T4): no
 * `reset`, the seeded rate sets are the data under test. Each of the four sets is a valid
 * `RateSet`, mid-period and on both bounds, with its SMIC and its mainland PAS grid.
 */
import { ContributionCodeSchema, rateFromPercent } from '@payli/contracts';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { createRateSetRepository, type RateSetRepository } from './rate-set-repository.ts';
import { startTestDb, type TestDb } from './testing-db.ts';

let testDb: TestDb;
let repository: RateSetRepository;

beforeAll(async () => {
  testDb = await startTestDb();
  repository = createRateSetRepository(testDb.db);
});

afterAll(async () => {
  await testDb.stop();
});

const SETS = [
  { from: '2026-01-01', middle: '2026-03-01', to: '2026-04-30', smic: 1202, grid: 2025 },
  { from: '2026-05-01', middle: '2026-05-15', to: '2026-05-31', smic: 1202, grid: 2026 },
  { from: '2026-06-01', middle: '2026-09-15', to: '2026-11-30', smic: 1231, grid: 2026 },
  { from: '2026-12-01', middle: '2026-12-15', to: '2026-12-31', smic: 1251, grid: 2026 },
] as const;

/** Second bracket and open last bracket of each mainland grid (BOFiP BOI-BAREME-000037). */
const GRID_MARKERS = {
  2025: { second: 162_000, last: 5_506_200 },
  2026: { second: 163_500, last: 5_555_800 },
} as const;

describe('getRateSet on the 2026 reference', () => {
  describe.each(SETS)('the set from $from to $to', ({ from, middle, to, smic, grid }) => {
    it.each([from, middle, to])('is returned on %s', async (date) => {
      const rateSet = await repository.getRateSet(date);
      expect(rateSet.validFrom).toBe(from);
      expect(rateSet.validTo).toBe(to);
      expect(rateSet.constants.smic_hourly).toBe(smic);
      expect(rateSet.contributions.map((rate) => rate.code)).toEqual(
        ContributionCodeSchema.options,
      );

      const mainland = rateSet.pasNeutralGrid.filter((bracket) => bracket.zone === 'mainland');
      expect(mainland).toHaveLength(rateSet.pasNeutralGrid.length);
      expect(mainland).toHaveLength(20);
      expect(mainland[0]).toEqual({
        zone: 'mainland',
        lowerBound: 0,
        upperBound: GRID_MARKERS[grid].second,
        rate: 0,
      });
      expect(mainland.at(-1)).toEqual({
        zone: 'mainland',
        lowerBound: GRID_MARKERS[grid].last,
        upperBound: null,
        rate: rateFromPercent('43'),
      });
    });
  });

  it('switches from the 2025 PAS grid to the 2026 one between April 30 and May 1', async () => {
    const april = await repository.getRateSet('2026-04-30');
    const may = await repository.getRateSet('2026-05-01');
    expect(april.pasNeutralGrid[1]?.lowerBound).toBe(162_000);
    expect(may.pasNeutralGrid[1]?.lowerBound).toBe(163_500);
  });

  it('carries the employer rates, maladie at 13 % and allocations familiales at 5.25 %', async () => {
    const rateSet = await repository.getRateSet('2026-03-01');
    const employer = Object.fromEntries(
      rateSet.contributions.map((rate) => [rate.code, rate.employerRate]),
    );
    expect(employer['maladie']).toBe(rateFromPercent('13'));
    expect(employer['allocations_familiales']).toBe(rateFromPercent('5.25'));
    expect(employer['apec']).toBe(rateFromPercent('0.036'));
    expect(employer['csg_deductible']).toBe(0);
  });
});
