/**
 * User story M2-US1: the manager adds and manages their employees.
 * Locked acceptance test: the screen tickets reuse its routes (`/employees`, `/employees/new`,
 * `/employees/[id]`), the `employees` labels of `fr.json` and the roles below (status and
 * contract as radios, filter as tabs, archiving behind an alert dialog). Every company, name and
 * NIR here is fictitious.
 */
import type { Page } from '@playwright/test';
import type { Sql } from 'postgres';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, test, validNir } from './fixtures';

const text = fr.employees;
const form = text.form;

/** Signs up a new company (unique email), completes it in the database, opens the employees. */
async function openEmployees(page: Page, db: Sql, email: string) {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);
  await page.goto('/employees');
  await expect(page.getByRole('heading', { level: 1, name: text.list.title })).toBeVisible();
}

/** Today in Paris, as `YYYY-MM-DD`: the hire date of every employee created here. */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

/** From the list, fills the creation form; the monthly hours keep their default (151,67). */
async function fillNewEmployee(page: Page, nir: string, baseSalary: string) {
  await page.getByRole('link', { name: text.list.add }).click();
  await expect(page).toHaveURL('/employees/new');
  await expect(page.getByRole('heading', { level: 1, name: form.createTitle })).toBeVisible();
  await page.getByLabel(form.lastName, { exact: true }).fill('Durand');
  await page.getByLabel(form.firstName, { exact: true }).fill('Léa');
  await page.getByLabel(form.nir).fill(nir);
  await page.getByLabel(form.birthDate).fill('1990-04-12');
  await page.getByLabel(form.addressLine1, { exact: true }).fill('8 rue des Lilas');
  await page.getByLabel(form.postalCode).fill('69003');
  await page.getByLabel(form.city).fill('Lyon');
  await page.getByLabel(form.jobTitle).fill('Vendeuse');
  await page.getByRole('radio', { name: form.statuses.nonCadre }).click();
  await page.getByRole('radio', { name: form.contractTypes.cdi }).click();
  await page.getByLabel(form.hireDate).fill(today());
  await page.getByLabel(form.baseSalary).fill(baseSalary);
}

const submit = (page: Page) => page.getByRole('button', { name: form.submit });

/** Saves the creation form: a created employee leaves the creation page. */
async function create(page: Page) {
  await submit(page).click();
  await expect(page).not.toHaveURL('/employees/new');
}
const row = (page: Page) => page.getByRole('row').filter({ hasText: 'Durand' });
const filter = (page: Page, name: string) => page.getByRole('tab', { name });

test.fixme('créer un salarié : il apparaît dans les actifs avec son NIR masqué', async ({
  page,
  db,
}) => {
  await openEmployees(page, db, 'creation@boulangerie-martin.fr');
  const nir = validNir();

  await fillNewEmployee(page, nir, '2 100,00');
  await create(page);

  await page.goto('/employees');
  await expect(row(page)).toBeVisible();
  await expect(row(page)).toContainText('Léa');
  await expect(row(page)).toContainText(`••••••••••${nir.slice(-5)}`);
  // The full NIR never reaches the list.
  await expect(page.getByText(nir)).toHaveCount(0);
});

test.fixme('un salaire sous le SMIC est refusé avec le minimum attendu', async ({ page, db }) => {
  await openEmployees(page, db, 'smic@boulangerie-martin.fr');

  await fillNewEmployee(page, validNir(), '1 000,00');
  await submit(page).click();

  // The minimum depends on the SMIC in force today: only its euro format is checked
  // (`\s` covers the narrow no-break space of the French number format).
  await expect(page.getByText(/SMIC.*\d{1,3}(?:\s\d{3})*,\d{2}\s€/)).toBeVisible();
  await expect(page).toHaveURL('/employees/new');
  await page.goto('/employees');
  await expect(row(page)).toHaveCount(0);
});

test.fixme('éditer puis archiver : le salarié quitte les actifs et reste dans les archivés', async ({
  page,
  db,
}) => {
  await openEmployees(page, db, 'archivage@boulangerie-martin.fr');
  await fillNewEmployee(page, validNir(), '2 100,00');
  await create(page);

  // Edit
  await page.goto('/employees');
  await row(page).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
  await page.getByLabel(form.jobTitle).fill('Responsable de boutique');
  await submit(page).click();
  // The save may land a moment after the click: reload the list until it shows.
  await expect(async () => {
    await page.goto('/employees');
    await expect(row(page)).toContainText('Responsable de boutique', { timeout: 1_000 });
  }).toPass();

  // Archive, behind a confirmation
  await row(page).getByRole('link').first().click();
  await page.getByRole('button', { name: text.archive.action, exact: true }).click();
  const dialog = page.getByRole('alertdialog', { name: text.archive.title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: text.archive.confirm }).click();
  await expect(dialog).toBeHidden();

  await page.goto('/employees');
  await expect(filter(page, text.list.filter.active)).toHaveAttribute('aria-selected', 'true');
  await expect(row(page)).toHaveCount(0);
  await filter(page, text.list.filter.archived).click();
  await expect(row(page)).toBeVisible();
  await expect(row(page)).toContainText('Responsable de boutique');
});
