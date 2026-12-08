/**
 * Pure helpers of the "E2E proofs" pull request comment: the E2E tests write one report per
 * screen (`proof.ts`), the CI job turns them into a single comment (`proof-comment.ts`).
 * Runs under `node` with type stripping: no TypeScript-only runtime syntax here.
 */

export type Impact = 'minor' | 'moderate' | 'serious' | 'critical';

export interface ProofViolation {
  id: string;
  impact: Impact | null;
  help: string;
  /** Number of elements that break the rule. */
  nodes: number;
}

export interface ProofVariant {
  /** `desktop-light`, `desktop-dark`, `mobile-light` or `mobile-dark`. */
  name: string;
  /** PNG path, relative to the proof folder. */
  image: string;
  violations: ProofViolation[];
}

export interface ProofReport {
  /** Folder-safe screen id, e.g. `login`. */
  screen: string;
  title: string;
  variants: ProofVariant[];
}

/** Hidden marker of the comment, so that each push updates it instead of adding one. */
export const PROOF_MARKER = '<!-- e2e-proofs -->';

const BLOCKING: ReadonlySet<Impact | null> = new Set(['serious', 'critical']);

/** The violations that fail the E2E job: impact `serious` or `critical`. */
export function blockingViolations(violations: ProofViolation[]): ProofViolation[] {
  return violations.filter(({ impact }) => BLOCKING.has(impact));
}

interface RenderOptions {
  /** URL of the folder that holds the PNGs, without a trailing slash. */
  imageBaseUrl: string;
  sha: string;
}

const THEMES = ['light', 'dark'] as const;
const DEVICES = ['desktop', 'mobile'] as const;

function image(report: ProofReport, name: string, options: RenderOptions): string {
  const variant = report.variants.find((candidate) => candidate.name === name);
  if (!variant) return '–';
  const width = name.startsWith('mobile') ? 160 : 360;
  return `<img src="${options.imageBaseUrl}/${variant.image}?raw=true" width="${String(width)}" alt="${report.title} ${name}">`;
}

function renderScreen(report: ProofReport, options: RenderOptions): string {
  const rows = DEVICES.map(
    (device) =>
      `| ${device} | ${THEMES.map((theme) => image(report, `${device}-${theme}`, options)).join(' | ')} |`,
  );
  const violations = report.variants.flatMap((variant) =>
    variant.violations.map(
      (v) =>
        `- \`${variant.name}\` · **${v.impact ?? 'unknown'}** · \`${v.id}\`: ${v.help} (${String(v.nodes)} element(s))`,
    ),
  );
  return [
    `### ${report.title}`,
    '',
    '| | light | dark |',
    '| --- | --- | --- |',
    ...rows,
    '',
    violations.length > 0 ? violations.join('\n') : 'No axe violation.',
  ].join('\n');
}

/** The comment body, or an empty string when no screen was captured (nothing to publish). */
export function renderComment(reports: ProofReport[], options: RenderOptions): string {
  if (reports.length === 0) return '';
  const blocking = reports.reduce(
    (count, report) =>
      count +
      report.variants.reduce(
        (sum, variant) => sum + blockingViolations(variant.violations).length,
        0,
      ),
    0,
  );
  const status =
    blocking === 0
      ? 'No serious or critical axe violation.'
      : `❌ ${String(blocking)} blocking axe violation(s) (serious or critical): the E2E job fails.`;
  return [
    PROOF_MARKER,
    '## E2E proofs',
    `Captures and axe report of commit ${options.sha}, from the E2E test seeds. ${status}`,
    ...reports.map((report) => renderScreen(report, options)),
  ].join('\n\n');
}
