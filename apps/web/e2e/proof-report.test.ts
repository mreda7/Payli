import { describe, expect, it } from 'vitest';

import {
  blockingViolations,
  PROOF_MARKER,
  renderComment,
  type ProofReport,
  type ProofViolation,
} from './proof-report';

const violation = (id: string, impact: ProofViolation['impact']): ProofViolation => ({
  id,
  impact,
  help: `Help for ${id}`,
  nodes: 2,
});

const variants = ['desktop-light', 'desktop-dark', 'mobile-light', 'mobile-dark'] as const;

function report(screen: string, violations: Partial<Record<string, ProofViolation[]>> = {}) {
  return {
    screen,
    title: `Screen ${screen}`,
    variants: variants.map((name) => ({
      name,
      image: `${screen}/${name}.png`,
      violations: violations[name] ?? [],
    })),
  } satisfies ProofReport;
}

const options = { imageBaseUrl: 'https://github.com/o/r/blob/proofs/pr-7/abc123', sha: 'abc123' };

describe('blockingViolations', () => {
  it('keeps only serious and critical violations', () => {
    const all = [
      violation('a', 'minor'),
      violation('b', 'moderate'),
      violation('c', 'serious'),
      violation('d', 'critical'),
      violation('e', null),
    ];
    expect(blockingViolations(all).map(({ id }) => id)).toEqual(['c', 'd']);
  });
});

describe('renderComment', () => {
  it('renders nothing without any report: a pull request without a screen publishes nothing', () => {
    expect(renderComment([], options)).toBe('');
  });

  it('starts with the marker that the CI job uses to update the same comment', () => {
    expect(renderComment([report('login')], options).startsWith(PROOF_MARKER)).toBe(true);
  });

  it('shows the four captures of each screen, light and dark, desktop and mobile', () => {
    const body = renderComment([report('login'), report('dashboard')], options);
    for (const screen of ['login', 'dashboard']) {
      expect(body).toContain(`Screen ${screen}`);
      for (const name of variants) {
        expect(body).toContain(`${options.imageBaseUrl}/${screen}/${name}.png?raw=true`);
      }
    }
    expect(body).toContain('abc123');
  });

  it('says when axe finds no violation', () => {
    const body = renderComment([report('login')], options);
    expect(body).toContain('No axe violation');
    expect(body).not.toContain('blocking');
  });

  it('lists each violation with its impact and variant, and counts the blocking ones', () => {
    const body = renderComment(
      [
        report('login', {
          'mobile-dark': [violation('color-contrast', 'serious')],
          'desktop-light': [violation('region', 'moderate')],
        }),
      ],
      options,
    );
    expect(body).toContain('1 blocking axe violation');
    expect(body).toMatch(/mobile-dark.*serious.*color-contrast/);
    expect(body).toMatch(/desktop-light.*moderate.*region/);
    expect(body).toContain('Help for color-contrast');
  });
});
