/** Accessibility of the employee form (M2-US1-T6), with its errors shown. Fictitious data only. */
import AxeBuilder from '@axe-core/playwright';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, test } from './fixtures';

test('le formulaire salarié, en erreur, n’a aucune violation axe', async ({ page, db }) => {
  const email = 'axe-formulaire@boulangerie-martin.fr';
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/employees/new');
  await page.getByRole('button', { name: fr.employees.form.submit }).click();
  await expect(page.getByLabel(fr.employees.form.lastName, { exact: true })).toBeFocused();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
