import { describe, expect, it } from 'vitest';

import { passwordStrength } from './password-strength';

describe('passwordStrength', () => {
  it('is 0 for an empty password', () => {
    expect(passwordStrength('')).toBe(0);
  });

  it('is never below 1 once something is typed', () => {
    expect(passwordStrength('a')).toBe(1);
  });

  it('adds a point for 8 and for 12 characters', () => {
    expect(passwordStrength('abcdefgh')).toBe(1);
    expect(passwordStrength('abcdefghijkl')).toBe(2);
  });

  it('adds a point for mixed case and for a digit with a symbol', () => {
    expect(passwordStrength('Abcdefgh')).toBe(2);
    expect(passwordStrength('Abcdefgh1!')).toBe(3);
    expect(passwordStrength('Pain-au-levain-2026')).toBe(4);
  });

  it('needs both a digit and a symbol for the last point', () => {
    expect(passwordStrength('abcdefgh1')).toBe(1);
    expect(passwordStrength('abcdefgh!')).toBe(1);
  });
});
