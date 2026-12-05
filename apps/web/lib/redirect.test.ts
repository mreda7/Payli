import { describe, expect, it } from 'vitest';

import { safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it('keeps a path of the site, with its query string', () => {
    expect(safeRedirect('/salaries?statut=actif')).toBe('/salaries?statut=actif');
    expect(safeRedirect('/')).toBe('/');
  });

  it('falls back to the dashboard when there is no next page', () => {
    expect(safeRedirect(undefined)).toBe('/');
    expect(safeRedirect(['/a', '/b'])).toBe('/');
    expect(safeRedirect('')).toBe('/');
  });

  it('refuses any other site (open redirect)', () => {
    expect(safeRedirect('https://evil.example')).toBe('/');
    expect(safeRedirect('//evil.example')).toBe('/');
    expect(safeRedirect('/\\evil.example')).toBe('/');
    expect(safeRedirect('/\tevil')).toBe('/');
  });

  it('never sends back to the log-in or sign-up page', () => {
    expect(safeRedirect('/login')).toBe('/');
    expect(safeRedirect('/signup?x=1')).toBe('/');
  });
});
