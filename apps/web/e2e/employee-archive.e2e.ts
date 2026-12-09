/**
 * Archiving an employee from their file (M2-US1-T9): behind a confirmation, read-only afterwards,
 * and the `EMPLOYEE_ARCHIVED` refusal translated from its code. Every company, name and NIR here
 * is fictitious.
 */
import type { Page } from '@playwright/test';
import type { Sql } from 'postgres';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, seedEmployees, test } from './fixtures';

const text = fr.employees;

/** Signs up a new company (unique email), completes it and gives it one employee, Léa Durand. */
async function signUpWithEmployee(
  page: Page,
  db: Sql,
  email: string,
  archived = false,
): Promise<string> {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa', archived }]);
  const [employee] = await db<{ id: string }[]>`
    select id from employees
    where company_id = (select company_id from users where email = ${email})`;
  if (!employee) throw new Error('seeded employee not found');
  return employee.id;
}

async function isArchived(db: Sql, id: string): Promise<boolean> {
  const [employee] = await db<{ archived: boolean }[]>`
    select archived_at is not null as archived from employees where id = ${id}`;
  return employee?.archived ?? false;
}

const archiveButton = (page: Page) =>
  page.getByRole('button', { name: text.archive.action, exact: true });
const dialog = (page: Page) => page.getByRole('alertdialog', { name: text.archive.title });

test('annuler la confirmation n’archive pas le salarié', async ({ page, db }) => {
  const id = await signUpWithEmployee(page, db, 'archive-annuler@boulangerie-martin.fr');
  await page.goto(`/employees/${id}`);

  await archiveButton(page).click();
  await expect(dialog(page)).toBeVisible();
  await expect(dialog(page)).toContainText(text.archive.description);
  await dialog(page).getByRole('button', { name: text.archive.cancel }).click();
  await expect(dialog(page)).toBeHidden();

  await expect(page).toHaveURL(`/employees/${id}`);
  await expect(page.getByText(text.form.archivedNotice)).toHaveCount(0);
  expect(await isArchived(db, id)).toBe(false);
});

test('après archivage, la fiche est en lecture seule et sans action d’archivage', async ({
  page,
  db,
}) => {
  const id = await signUpWithEmployee(page, db, 'archive-confirmer@boulangerie-martin.fr');
  await page.goto(`/employees/${id}`);

  await archiveButton(page).click();
  await dialog(page).getByRole('button', { name: text.archive.confirm }).click();
  await expect(dialog(page)).toBeHidden();

  await expect(page.getByText(text.form.archivedNotice)).toBeVisible();
  await expect(archiveButton(page)).toHaveCount(0);
  await expect(page.getByLabel(text.form.jobTitle)).toBeDisabled();
  expect(await isArchived(db, id)).toBe(true);
});

test('la fiche d’un salarié déjà archivé n’offre pas d’action d’archivage', async ({
  page,
  db,
}) => {
  const id = await signUpWithEmployee(page, db, 'archive-deja@boulangerie-martin.fr', true);

  await page.goto(`/employees/${id}`);

  await expect(page.getByText(text.form.archivedNotice)).toBeVisible();
  await expect(archiveButton(page)).toHaveCount(0);
});

test('un salarié archivé entre-temps : le refus est traduit et la fiche passe en lecture seule', async ({
  page,
  db,
}) => {
  const id = await signUpWithEmployee(page, db, 'archive-conflit@boulangerie-martin.fr');
  await page.goto(`/employees/${id}`);
  await expect(archiveButton(page)).toBeVisible();
  // Another tab archives the employee while this file is open.
  await db`update employees set archived_at = now() where id = ${id}`;

  await archiveButton(page).click();
  await dialog(page).getByRole('button', { name: text.archive.confirm }).click();

  await expect(page.getByText(fr.errors.codes.EMPLOYEE_ARCHIVED)).toBeVisible();
  await expect(page.getByText(text.form.archivedNotice)).toBeVisible();
  await expect(archiveButton(page)).toHaveCount(0);
});

test('enregistrer une fiche archivée entre-temps : le refus est traduit et la fiche passe en lecture seule', async ({
  page,
  db,
}) => {
  const id = await signUpWithEmployee(page, db, 'enregistrement-conflit@boulangerie-martin.fr');
  await page.goto(`/employees/${id}`);
  await expect(archiveButton(page)).toBeVisible();
  // Another tab archives the employee while this file is open.
  await db`update employees set archived_at = now() where id = ${id}`;

  await page.getByLabel(text.form.baseSalary).fill('2 300,00');
  await page.getByRole('button', { name: text.form.submit }).click();

  await expect(page.getByText(fr.errors.codes.EMPLOYEE_ARCHIVED)).toBeVisible();
  await expect(page.getByText(text.form.archivedNotice)).toBeVisible();
  await expect(page.getByRole('button', { name: text.form.submit })).toHaveCount(0);
});
