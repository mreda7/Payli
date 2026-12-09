/** Accessibility of the employee list (M2-US1-T5), filled and paginated. Fictitious data only. */
import AxeBuilder from '@axe-core/playwright';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, seedEmployees, test } from './fixtures';

test('la liste des salariés, paginée, n’a aucune violation axe', async ({ page, db }) => {
  const email = 'axe-salaries@boulangerie-martin.fr';
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);
  await seedEmployees(
    db,
    email,
    Array.from({ length: 21 }, (_, index) => ({
      lastName: `Martin-${String(index + 1).padStart(2, '0')}`,
      firstName: 'Alex',
    })),
  );

  // Narrow screen: the table scrolls sideways and its region must take the keyboard focus.
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/employees');
  await expect(
    page.getByRole('navigation', { name: fr.employees.list.pagination.label }),
  ).toBeVisible();
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
