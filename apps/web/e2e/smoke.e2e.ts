import fr from '../messages/fr.json' with { type: 'json' };
import { verificationLink } from './email';
import { expect, test } from './fixtures';

test('la page d’accueil charge, en français, avec l’API connectée', async ({ page }) => {
  // The dashboard needs a session: sign up, confirm the address from the email, then log in.
  const email = 'smoke@boulangerie-martin.fr';
  const password = 'pain-au-levain-2026';
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.companyName).fill('Boulangerie Martin SARL');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page.getByRole('heading', { name: fr.auth.checkEmail.title })).toBeVisible();
  await page.goto(await verificationLink(email));
  await page.getByRole('main').getByText(fr.auth.verifyEmail.logIn).click();
  await page.getByLabel(fr.auth.login.email).fill(email);
  await page.getByLabel(fr.auth.login.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: fr.auth.login.submit }).click();

  await expect(page.getByRole('heading', { level: 1, name: 'Tableau de bord' })).toBeVisible();
  await expect(page).toHaveTitle('Payli');
  await expect(page.locator('html')).toHaveAttribute('lang', 'fr');
  // Chaîne complète : web → API → Postgres E2E.
  await expect(page.getByText('API connectée')).toBeVisible();
});
