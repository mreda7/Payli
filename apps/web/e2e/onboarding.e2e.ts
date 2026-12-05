import type { Page } from '@playwright/test';

import fr from '../messages/fr.json' with { type: 'json' };
import { expect, test } from './fixtures';

// The API searches `e2e/directory-stub.ts`: "martin" finds two companies, "indispo" answers 503.
const text = fr.onboarding;
const steps = text.steps;

/** Opens a new account (unique email), then the onboarding. */
async function startOnboarding(page: Page, email: string) {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.companyName).fill('Boulangerie Martin SARL');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  await page.goto('/onboarding');
}

const search = (page: Page) => page.getByRole('combobox', { name: text.search.label });
const counter = (current: number) =>
  steps.counter.replace('{current}', String(current)).replace('{total}', '3');

test('la recherche propose les entreprises de l’annuaire, au clavier', async ({ page }) => {
  await startOnboarding(page, 'recherche@boulangerie-martin.fr');
  await expect(search(page)).toBeFocused();

  await search(page).fill('martin');
  const options = page.getByRole('option');
  await expect(options).toHaveCount(2);
  await expect(options.first()).toContainText('BOULANGERIE MARTIN');
  await expect(options.first()).toContainText('732 829 320 00074');
  await expect(options.first()).toContainText(text.search.headOffice);
  await expect(search(page)).toHaveAttribute('aria-expanded', 'true');
  await expect(options.first()).toHaveAttribute('aria-selected', 'true');

  await search(page).press('ArrowDown');
  await expect(options.nth(1)).toHaveAttribute('aria-selected', 'true');
  await expect(search(page)).toHaveAttribute(
    'aria-activedescendant',
    (await options.nth(1).getAttribute('id')) ?? '',
  );

  await search(page).press('Escape');
  await expect(search(page)).toHaveAttribute('aria-expanded', 'false');

  await search(page).fill('zzzz introuvable');
  await expect(page.getByText(text.search.empty)).toBeVisible();
});

test('choisir un résultat préremplit les étapes, qu’on parcourt sans rien perdre', async ({
  page,
}) => {
  await startOnboarding(page, 'preremplissage@boulangerie-martin.fr');
  await search(page).fill('martin');
  await expect(page.getByRole('option')).toHaveCount(2);
  await search(page).press('ArrowDown');
  await search(page).press('Enter');

  const legalName = page.getByLabel(text.form.legalName);
  await expect(page.getByText(counter(1))).toBeVisible();
  await expect(legalName).toHaveValue('MARTIN ET FILS PLOMBERIE');
  await expect(page.getByLabel(text.form.siret)).toHaveValue('55210055400013');
  await expect(page.getByText(text.form.prefilled).first()).toBeVisible();

  // Prefilled fields stay editable.
  await legalName.fill('Martin et Fils');
  await page.getByRole('button', { name: text.form.continue }).click();
  await expect(page.getByText(counter(2))).toBeVisible();
  await expect(page.getByLabel(text.form.postalCode)).toHaveValue('69007');

  await page.getByRole('button', { name: text.form.continue }).click();
  await expect(page.getByText(counter(3))).toBeVisible();
  // Several agreements: the user picks one; AT/MP rate and first payroll date stay empty.
  await expect(page.getByRole('radio')).toHaveCount(2);
  await page.getByText(text.form.idccChoice.replace('{code}', '1596')).click();
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(1);
  await expect(page.getByLabel(text.form.idccOther)).toHaveValue('1596');
  await expect(page.getByLabel(text.form.atMpRate)).toHaveValue('');
  await expect(page.getByLabel(text.form.firstPayrollDate)).toHaveValue('');

  await page.getByRole('button', { name: text.form.back }).click();
  await page.getByRole('button', { name: text.form.back }).click();
  await expect(legalName).toHaveValue('Martin et Fils');
});

test('choisir une autre entreprise demande avant de remplacer les valeurs', async ({ page }) => {
  await startOnboarding(page, 'remplacement@boulangerie-martin.fr');
  await search(page).fill('martin');
  await page.getByRole('option').first().click();
  await expect(page.getByLabel(text.form.legalName)).toHaveValue('BOULANGERIE MARTIN');

  await page.getByRole('button', { name: text.form.changeCompany }).click();
  await search(page).fill('martin');
  await page.getByRole('option').nth(1).click();
  const dialog = page.getByRole('alertdialog', { name: text.replace.title });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: text.replace.confirm }).click();

  await expect(dialog).toBeHidden();
  await expect(page.getByLabel(text.form.legalName)).toHaveValue('MARTIN ET FILS PLOMBERIE');
});

test('garder ses informations laisse l’IDCC retenu visible et modifiable', async ({ page }) => {
  await startOnboarding(page, 'garder@boulangerie-martin.fr');
  await search(page).fill('martin');
  await page.getByRole('option').first().click();

  await page.getByRole('button', { name: text.form.changeCompany }).click();
  await search(page).fill('martin');
  await page.getByRole('option').nth(1).click();
  await page.getByRole('button', { name: text.replace.keep }).click();

  await expect(page.getByLabel(text.form.legalName)).toHaveValue('BOULANGERIE MARTIN');
  await page.getByRole('button', { name: text.form.continue }).click();
  await page.getByRole('button', { name: text.form.continue }).click();
  // 0843 is not among the suggestions (1597, 1596): no radio is checked, the field shows it.
  await expect(page.getByRole('radio', { checked: true })).toHaveCount(0);
  await expect(page.getByLabel(text.form.idccOther)).toHaveValue('0843');
});

test('annuaire indisponible : la saisie manuelle reste possible', async ({ page }) => {
  await startOnboarding(page, 'indispo@boulangerie-martin.fr');
  await search(page).fill('indispo');
  await expect(page.getByText(fr.errors.codes.LOOKUP_UNAVAILABLE)).toBeVisible();

  await page.getByRole('button', { name: text.search.manualEntry, exact: true }).click();
  await expect(page.getByText(counter(1))).toBeVisible();
  await expect(page.getByLabel(text.form.legalName)).toHaveValue('');
});
