/**
 * PR proofs: when `PROOF_DIR` is set (the CI E2E job), `captureProof` captures the current screen
 * in desktop and mobile, light and dark, runs axe on each variant and writes the report that
 * `proof-comment.ts` publishes. A serious or critical violation fails the test. Without
 * `PROOF_DIR` it does nothing: local runs stay fast.
 * The PNGs are kept for good on the `proofs` branch: capture only screens filled with the
 * fictitious E2E seeds, never real personal data.
 */
import { mkdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import { expect } from './fixtures';
import { blockingViolations, type ProofReport, type ProofVariant } from './proof-report';

const DEVICES = [
  { name: 'desktop', size: { width: 1440, height: 900 } },
  { name: 'mobile', size: { width: 390, height: 844 } },
] as const;
const THEMES = ['light', 'dark'] as const;

/**
 * Dark mode is the `dark` class on `<html>` (`globals.css`). Transitions are off while it
 * switches: axe would otherwise read the colors halfway through a `transition-colors`.
 */
async function setDark(page: Page, dark: boolean) {
  await page.evaluate((on) => {
    const freeze = document.createElement('style');
    freeze.textContent = '*, *::before, *::after { transition: none !important; }';
    document.head.append(freeze);
    document.documentElement.classList.toggle('dark', on);
    // Applies the new colors before the transitions come back.
    document.body.getBoundingClientRect();
    freeze.remove();
  }, dark);
}

export async function captureProof(page: Page, screen: string, title: string): Promise<void> {
  const dir = process.env['PROOF_DIR'];
  if (!dir) return;
  await mkdir(join(dir, screen), { recursive: true });
  const initialSize = page.viewportSize();
  const variants: ProofVariant[] = [];

  for (const device of DEVICES) {
    await page.setViewportSize(device.size);
    for (const theme of THEMES) {
      await setDark(page, theme === 'dark');
      const name = `${device.name}-${theme}`;
      const image = `${screen}/${name}.png`;
      await page.screenshot({ path: join(dir, image), fullPage: true, animations: 'disabled' });
      const { violations } = await new AxeBuilder({ page }).analyze();
      variants.push({
        name,
        image,
        violations: violations.map(({ id, impact, help, nodes }) => ({
          id,
          impact: impact ?? null,
          help,
          nodes: nodes.length,
        })),
      });
    }
  }

  await setDark(page, false);
  if (initialSize) await page.setViewportSize(initialSize);
  const report: ProofReport = { screen, title, variants };
  await writeFile(join(dir, `${screen}.json`), JSON.stringify(report, null, 2));

  const blocking = variants.flatMap((variant) =>
    blockingViolations(variant.violations).map(({ id }) => `${variant.name}: ${id}`),
  );
  expect(blocking, `serious or critical axe violations on ${screen}`).toEqual([]);
}
