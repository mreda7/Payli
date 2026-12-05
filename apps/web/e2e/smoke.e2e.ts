import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, test } from './fixtures';

test('la page d’accueil charge, en français, avec l’API connectée', async ({ page, db }) => {
  // The dashboard needs a session: open one through the sign-up page.
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.companyName).fill('Boulangerie Martin SARL');
  await page.getByLabel(fr.auth.signUp.email).fill('smoke@boulangerie-martin.fr');
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  // The dashboard opens once the onboarding is done.
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, 'smoke@boulangerie-martin.fr');
  await page.goto('/');

  await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  await expect(page).toHaveTitle('Payli');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  // Chaîne complète : web → API → Postgres E2E.
  await expect(page.getByText('API connectée')).toBeVisible();
});
