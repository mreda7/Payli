import { afterEach, describe, expect, it, vi } from 'vitest';

async function chromiumProjectUse(channel: string | undefined) {
  vi.resetModules();
  vi.stubEnv('PLAYWRIGHT_CHANNEL', channel);
  const { default: config } = await import('./playwright.config');
  const project = config.projects?.find((p) => p.name === 'chromium');
  expect(project).toBeDefined();
  return project?.use ?? {};
}

describe('playwright.config: PLAYWRIGHT_CHANNEL', () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it('applies a named channel to the chromium project', async () => {
    const use = await chromiumProjectUse('chrome');
    expect(use.channel).toBe('chrome');
  });

  it("keeps Playwright's Chromium when the variable is unset", async () => {
    const use = await chromiumProjectUse(undefined);
    expect(use).not.toHaveProperty('channel');
  });

  it("keeps Playwright's Chromium when the variable is empty", async () => {
    const use = await chromiumProjectUse('');
    expect(use).not.toHaveProperty('channel');
  });
});
