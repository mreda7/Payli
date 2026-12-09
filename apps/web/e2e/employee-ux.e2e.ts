/**
 * UX touch-ups of the employee screens (M2-US1-T11): a toast after each save, the fixed
 * vocabulary, a plain PAS rate hint and a list toolbar that fits a 375 px screen. Every company,
 * name and NIR here is fictitious.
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

const submit = (page: Page) => page.getByRole('button', { name: form.submit });
const row = (page: Page) => page.getByRole('row').filter({ hasText: 'Durand' });

test('un toast confirme la création puis la modification d’un salarié', async ({ page, db }) => {
  await signUp(page, db, 'toast@boulangerie-martin.fr');
  await page.goto('/employees/new');

  await page.getByLabel(form.lastName, { exact: true }).fill('Durand');
  await page.getByLabel(form.firstName, { exact: true }).fill('Léa');
  await page.getByLabel(form.nir).fill(validNir());
  await page.getByLabel(form.birthDate).fill('1990-04-12');
  await page.getByLabel(form.addressLine1, { exact: true }).fill('8 rue des Lilas');
  await page.getByLabel(form.postalCode).fill('69003');
  await page.getByLabel(form.city).fill('Lyon');
  await page.getByLabel(form.jobTitle).fill('Vendeuse');
  await page.getByRole('radio', { name: form.statuses.nonCadre }).click();
  await page.getByRole('radio', { name: form.contractTypes.cdi }).click();
  await page.getByLabel(form.hireDate).fill(today());
  await page.getByLabel(form.baseSalary).fill('2 100,00');
  await submit(page).click();

  await expect(page).toHaveURL('/employees');
  await expect(page.getByText('Salarié ajouté.')).toBeVisible();

  await row(page).getByRole('link').first().click();
  await expect(page).toHaveURL(/\/employees\/[0-9a-f-]{36}$/);
  await page.getByLabel(form.jobTitle).fill('Responsable de boutique');
  await submit(page).click();

  await expect(page).toHaveURL('/employees');
  await expect(page.getByText('Fiche enregistrée.')).toBeVisible();
});

test('la liste vide parle de bulletins de paie', async ({ page, db }) => {
  await signUp(page, db, 'vocabulaire@boulangerie-martin.fr');
  await page.goto('/employees');

  await expect(page.getByText(text.list.empty.title)).toBeVisible();
  await expect(page.getByText(/bulletins de paie/)).toBeVisible();
  await expect(page.getByText(/fiches de paie/)).toHaveCount(0);
});

test('l’aide du taux de prélèvement est courte et sans sigle', async ({ page, db }) => {
  await signUp(page, db, 'aide-pas@boulangerie-martin.fr');
  await page.goto('/employees/new');

  await expect(
    page.getByText(
      'En %, communiqué par l’administration fiscale. Si tu ne le connais pas, laisse vide : le taux neutre s’applique.',
    ),
  ).toBeVisible();
  await expect(page.getByText(/DSN/)).toHaveCount(0);
});

test('à 375 px, la barre de la liste tient dans l’écran et seule la table défile', async ({
  page,
  db,
}) => {
  const email = 'mobile@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [
    { lastName: 'Durand', firstName: 'Léa', jobTitle: 'Responsable de boutique' },
    { lastName: 'Martin', firstName: 'Hugo' },
  ]);
  await page.setViewportSize({ width: 375, height: 812 });
  await page.goto('/employees');
  await expect(row(page)).toBeVisible();

  // On mobile the search field spans the toolbar: its edges are those of the toolbar's content,
  // inside the card padding. A control past them is cut by the card or sticks to its border.
  const column = await page.getByRole('searchbox', { name: text.list.search }).boundingBox();
  expect(column).not.toBeNull();
  const left = column?.x ?? 0;
  const right = left + (column?.width ?? 0);
  for (const control of [
    page.getByRole('link', { name: text.list.add }),
    page.getByRole('tab', { name: text.list.filter.active }),
    page.getByRole('tab', { name: text.list.filter.archived }),
  ]) {
    await expect(control).toBeInViewport({ ratio: 1 });
    const box = await control.boundingBox();
    expect(box).not.toBeNull();
    expect(box?.x ?? 0).toBeGreaterThanOrEqual(left);
    expect((box?.x ?? 0) + (box?.width ?? 0)).toBeLessThanOrEqual(right);
    // Not truncated: the label fits in its box.
    const clipped = await control.evaluate((element) => element.scrollWidth > element.clientWidth);
    expect(clipped).toBe(false);
  }

  const pageScrolls = await page.evaluate(
    () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
  );
  expect(pageScrolls).toBe(false);
});
