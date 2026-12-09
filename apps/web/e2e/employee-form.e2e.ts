/**
 * Employee creation and edit form (M2-US1-T6): every field of the user story, salary typed in
 * euros, SMIC refusal with the minimum, archived employee read-only. Every company, name and NIR
 * here is fictitious.
 */
import type { Page } from '@playwright/test';
import type { Sql } from 'postgres';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, seedEmployees, test, validNir } from './fixtures';

const text = fr.employees;
const form = text.form;

/** Signs up a new company (unique email) and completes it in the database. */
async function signUp(page: Page, db: Sql, email: string) {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);
}

/** Today in Paris, as `YYYY-MM-DD`: the SMIC rule reads the rate set in force on that day. */
function today(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date());
}

/** Fills every required field of the creation form, already open. */
async function fillRequired(page: Page, nir: string, baseSalary: string) {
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
const row = (page: Page) => page.getByRole('row').filter({ hasText: 'Durand' });

test('le menu de commandes ouvre le formulaire de création', async ({ page, db }) => {
  await signUp(page, db, 'commande-salarie@boulangerie-martin.fr');
  await page.goto('/');

  await page.keyboard.press('ControlOrMeta+k');
  await page
    .getByRole('combobox', { name: fr.shell.commands.placeholder })
    .fill(fr.shell.commands.actions.addEmployee);
  await page.keyboard.press('Enter');

  await expect(page).toHaveURL('/employees/new');
  await expect(page.getByRole('heading', { level: 1, name: form.createTitle })).toBeVisible();
});

test('créer puis éditer un salarié : les montants saisis en euros sont relus', async ({
  page,
  db,
}) => {
  await signUp(page, db, 'formulaire@boulangerie-martin.fr');
  await page.goto('/employees/new');
  await expect(page.getByRole('heading', { level: 1, name: form.createTitle })).toBeVisible();
  // Every field of the user story is on the form, the hours prefilled with the legal month.
  for (const label of [form.addressLine2, form.classification, form.exitDate, form.pasRate]) {
    await expect(page.getByLabel(label, { exact: true })).toBeVisible();
  }
  await expect(page.getByLabel(form.monthlyHours)).toHaveValue('151,67');

  await fillRequired(page, validNir(), '2 100,50');
  await page.getByLabel(form.pasRate).fill('7,5');
  await submit(page).click();

  await expect(page).toHaveURL('/employees');
  await expect(row(page)).toContainText('Vendeuse');

  await row(page).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
  await expect(page.getByRole('heading', { level: 1, name: /Léa Durand/ })).toBeVisible();
  await expect(page.getByLabel(form.baseSalary)).toHaveValue(/^2\s?100,50$/);
  await expect(page.getByLabel(form.pasRate)).toHaveValue('7,5');
  await expect(page.getByLabel(form.monthlyHours)).toHaveValue('151,67');

  await page.getByLabel(form.jobTitle).fill('Responsable de boutique');
  await submit(page).click();
  await expect(page).toHaveURL('/employees');
  await expect(row(page)).toContainText('Responsable de boutique');
});

test('un salaire sous le SMIC est refusé sous le champ, avec le minimum en euros', async ({
  page,
  db,
}) => {
  await signUp(page, db, 'sous-smic@boulangerie-martin.fr');
  await page.goto('/employees/new');

  await fillRequired(page, validNir(), '1 000,00');
  await submit(page).click();

  const salary = page.getByLabel(form.baseSalary);
  await expect(salary).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(/SMIC.*\d{1,3}(?:\s\d{3})*,\d{2}\s€/)).toBeVisible();
  await expect(page).toHaveURL('/employees/new');
});

test('un salaire illisible est refusé avant tout envoi', async ({ page, db }) => {
  await signUp(page, db, 'illisible@boulangerie-martin.fr');
  await page.goto('/employees/new');

  await fillRequired(page, validNir(), 'deux mille');
  await submit(page).click();

  await expect(page.getByText(form.errors.salaryInvalid)).toBeVisible();
  await expect(page.getByLabel(form.baseSalary)).toBeFocused();
  await expect(page).toHaveURL('/employees/new');
});

test('la fiche d’un salarié archivé est en lecture seule', async ({ page, db }) => {
  const email = 'archive-lecture@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa', archived: true }]);
  const [archived] = await db<{ id: string }[]>`
    select id from employees
    where company_id = (select company_id from users where email = ${email})`;
  if (!archived) throw new Error('seeded employee not found');

  await page.goto(`/employees/${archived.id}`);

  await expect(page.getByRole('heading', { level: 1, name: /Léa Durand/ })).toBeVisible();
  await expect(page.getByText(form.archivedNotice)).toBeVisible();
  await expect(page.getByLabel(form.lastName, { exact: true })).toBeDisabled();
  await expect(page.getByLabel(form.baseSalary)).toBeDisabled();
  await expect(page.getByLabel(form.baseSalary)).toHaveValue(/^2\s?100,00$/);
  await expect(page.getByRole('radio', { name: form.statuses.nonCadre })).toBeDisabled();
  await expect(submit(page)).toHaveCount(0);
});

test('une fiche inconnue répond par la page introuvable', async ({ page, db }) => {
  await signUp(page, db, 'inconnu@boulangerie-martin.fr');

  const response = await page.goto('/employees/00000000-0000-4000-8000-000000000000');

  expect(response?.status()).toBe(404);
});

test('quitter un formulaire modifié demande confirmation', async ({ page, db }) => {
  await signUp(page, db, 'quitter@boulangerie-martin.fr');
  await page.goto('/employees/new');

  // An untouched form leaves at once.
  await page.getByRole('link', { name: form.cancel }).click();
  await expect(page).toHaveURL('/employees');

  await page.goto('/employees/new');
  await page.getByLabel(form.lastName, { exact: true }).fill('Durand');
  await page.getByRole('link', { name: form.back }).click();
  const dialog = page.getByRole('alertdialog', { name: form.leave.title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: form.leave.stay }).click();
  await expect(dialog).toBeHidden();
  await expect(page).toHaveURL('/employees/new');
  await expect(page.getByLabel(form.lastName, { exact: true })).toHaveValue('Durand');

  await page.getByRole('link', { name: form.cancel }).click();
  await page
    .getByRole('alertdialog', { name: form.leave.title })
    .getByRole('button', { name: form.leave.confirm })
    .click();
  await expect(page).toHaveURL('/employees');
});

test('une fiche inconnue affiche une page introuvable en français', async ({ page, db }) => {
  await signUp(page, db, 'introuvable@boulangerie-martin.fr');

  await page.goto('/employees/00000000-0000-4000-8000-000000000000');

  await expect(page.getByRole('heading', { level: 1, name: text.notFound.title })).toBeVisible();
  await page.getByRole('link', { name: text.notFound.back }).click();
  await expect(page).toHaveURL('/employees');
});

test('le menu latéral et le retour du navigateur demandent aussi confirmation', async ({
  page,
  db,
}) => {
  await signUp(page, db, 'garde-navigation@boulangerie-martin.fr');
  await page.goto('/employees');
  await page.getByRole('link', { name: text.list.add }).click();
  await expect(page).toHaveURL('/employees/new');
  await page.getByLabel(form.lastName, { exact: true }).fill('Durand');

  const dialog = page.getByRole('alertdialog', { name: form.leave.title });
  await page.getByRole('link', { name: fr.nav.dashboard }).click();
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: form.leave.stay }).click();
  await expect(page).toHaveURL('/employees/new');

  await page.goBack();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL('/employees/new');
  await dialog.getByRole('button', { name: form.leave.stay }).click();
  await expect(page.getByLabel(form.lastName, { exact: true })).toHaveValue('Durand');

  await page.goBack();
  await dialog.getByRole('button', { name: form.leave.confirm }).click();
  await expect(page).toHaveURL('/employees');
});

test('après un retour sur un formulaire redevenu intact, une nouvelle saisie reste protégée', async ({
  page,
  db,
}) => {
  await signUp(page, db, 'garde-retour-intact@boulangerie-martin.fr');
  await page.goto('/employees');
  await page.getByRole('link', { name: text.list.add }).click();
  await expect(page).toHaveURL('/employees/new');
  const lastName = page.getByLabel(form.lastName, { exact: true });

  // A first dirty period, undone: Back only consumes the guard's extra history entry.
  await lastName.fill('Durand');
  await lastName.fill('');
  await page.goBack();
  await expect(page).toHaveURL('/employees/new');

  const dialog = page.getByRole('alertdialog', { name: form.leave.title });
  await lastName.fill('Martin');
  await page.goBack();
  await expect(dialog).toBeVisible();
  await expect(page).toHaveURL('/employees/new');
  await dialog.getByRole('button', { name: form.leave.stay }).click();
  await expect(lastName).toHaveValue('Martin');
});

test('après un enregistrement, le retour du navigateur montre les valeurs enregistrées', async ({
  page,
  db,
}) => {
  const email = 'retour-fiche@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa' }]);
  await page.goto('/employees');
  await row(page).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);

  await page.getByLabel(form.baseSalary).fill('2 300,00');
  await submit(page).click();
  await expect(page).toHaveURL('/employees');

  await page.goBack();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
  await expect(page.getByLabel(form.baseSalary)).toHaveValue(/^2\s?300,00$/);
});

test('un formulaire ouvert pour une entreprise n’enregistre rien dans une autre', async ({
  page,
  context,
  db,
}) => {
  // Company B, signed out at once.
  const other = 'formulaire-onglet-b@boulangerie-martin.fr';
  await signUp(page, db, other);
  await page.goto('/');
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');

  // Company A fills the creation form in the first tab.
  await signUp(page, db, 'formulaire-onglet-a@boulangerie-martin.fr');
  await page.goto('/employees/new');
  await fillRequired(page, validNir(), '2 100,00');

  // In a second tab, A signs out and B signs in: the cookie now belongs to B.
  const tab = await context.newPage();
  await tab.goto('/');
  await tab.getByRole('button', { name: fr.nav.signOut }).click();
  await tab.getByLabel(fr.auth.login.email).fill(other);
  await tab.getByLabel(fr.auth.login.password, { exact: true }).fill('pain-au-levain-2026');
  await tab.getByRole('button', { name: fr.auth.login.submit }).click();
  await expect(tab.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();

  await submit(page).click();

  await expect(page.getByText(fr.errors.codes.UNAUTHORIZED)).toBeVisible();
  await expect(page).toHaveURL('/employees/new');
  const created = await db`
    select 1 from employees
    where company_id in (
      select company_id from users
      where email in (${other}, 'formulaire-onglet-a@boulangerie-martin.fr'))`;
  expect(created).toHaveLength(0);
});
