import { expect, test } from './fixtures';

test('la page d’accueil charge, en français, avec l’API connectée', async ({ page }) => {
  await page.goto('/');

  await expect(page).toHaveTitle('Payli');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  // Chaîne complète : web → API → Postgres E2E.
  await expect(page.getByText('API connectée')).toBeVisible();
});
