import { fileURLToPath } from 'node:url';

import { defineConfig, devices } from '@playwright/test';

import {
  API_PORT,
  API_URL,
  E2E_DATABASE_URL,
  EMAIL_OUTBOX_DIR,
  WEB_PORT,
  WEB_URL,
} from './e2e/env';

const isCI = Boolean(process.env['CI']);

export default defineConfig({
  testDir: './e2e',
  testMatch: '**/*.e2e.ts',
  globalSetup: './e2e/global-setup.ts',
  // Base partagée et remise à zéro par fichier : exécution en série.
  workers: 1,
  fullyParallel: false,
  forbidOnly: isCI,
  retries: isCI ? 1 : 0,
  reporter: isCI ? [['github'], ['html', { open: 'never' }]] : [['list']],
  use: {
    baseURL: WEB_URL,
    locale: 'fr-FR',
    timezoneId: 'Europe/Paris',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      name: 'API',
      command: 'node --import ./src/instrument.ts src/server.ts',
      cwd: fileURLToPath(new URL('../api', import.meta.url)),
      // Prête dès l'écoute : la base E2E n'est créée qu'ensuite, par globalSetup.
      wait: { stdout: /écoute/ },
      env: {
        PORT: String(API_PORT),
        DATABASE_URL: E2E_DATABASE_URL,
        // Test-only value: signs the session cookies of the E2E API.
        BETTER_AUTH_SECRET: 'e2e-secret-not-for-real-use-0123456789',
        BETTER_AUTH_URL: API_URL,
        // Emails go to files and link to the E2E web app; an empty key wins over one exported
        // in the shell, so no E2E email reaches Scaleway.
        SCW_TEM_SECRET_KEY: '',
        EMAIL_OUTBOX_DIR,
        WEB_URL,
      },
      reuseExistingServer: !isCI,
      gracefulShutdown: { signal: 'SIGTERM', timeout: 2_000 },
    },
    {
      name: 'Web',
      // Build de production, comme en déploiement.
      command: `pnpm build && pnpm exec next start --port ${String(WEB_PORT)}`,
      // Prêt quand Next affiche « Ready », sans charger de page avant globalSetup.
      wait: { stdout: /Ready in/ },
      env: { API_URL },
      timeout: 180_000,
      reuseExistingServer: !isCI,
    },
  ],
});
