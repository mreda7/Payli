import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';

import fr from '../messages/fr.json' with { type: 'json' };
import { expect, test } from './fixtures';
import { captureProof } from './proof';

// The API searches `e2e/directory-stub.ts`: "martin" finds two companies, "indispo" answers 503.
const text = fr.onboarding;
const steps = text.steps;

/** Opens a new account (unique email): sign-up leads straight to the onboarding. */
async function startOnboarding(page: Page, email: string) {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
}

const errors = fr.company.errors;

/** No axe violation on the screen as it is now. */
async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(
    violations.map(({ id, nodes }) => `${id}: ${nodes.map((node) => node.html).join(', ')}`),
  ).toEqual([]);
}

/** Signs out from the onboarding bar. */
async function signOut(page: Page) {
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');
}

/** Picks a directory result ("martin": 0 = BOULANGERIE MARTIN, 1 = MARTIN ET FILS PLOMBERIE). */
async function pickCompany(page: Page, index: number) {
  await search(page).fill('martin');
  await page.getByRole('option').nth(index).click();
}

/** From the first form step to the summary, with the payroll fields the directory never fills. */
async function reachSummary(page: Page) {
  await continueButton(page).click();
  await continueButton(page).click();
  await page.getByLabel(text.form.atMpRate).fill('1,30');
  await page.getByLabel(text.form.firstPayrollDate).fill('2027-01-01');
  await continueButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: text.summary.title })).toBeVisible();
}

const continueButton = (page: Page) => page.getByRole('button', { name: text.form.continue });
const search = (page: Page) => page.getByRole('combobox', { name: text.search.label });
const counter = (current: number) =>
  steps.counter.replace('{current}', String(current)).replace('{total}', '4');

test('la recherche propose les entreprises de l’annuaire, au clavier', async ({ page }) => {
  await startOnboarding(page, 'recherche@boulangerie-martin.fr');
  await expect(search(page)).toBeFocused();
  await captureProof(page, 'onboarding', 'Onboarding: company search');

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
  await expect(page.getByLabel(text.form.siret)).toHaveValue('552 100 554 00013');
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

test('chaque étape vérifie ses champs, avec le masque et la clé du SIRET', async ({ page }) => {
  await startOnboarding(page, 'validation@boulangerie-martin.fr');
  await page.getByRole('button', { name: text.search.notFound }).click();

  await continueButton(page).click();
  const legalName = page.getByLabel(text.form.legalName);
  await expect(legalName).toBeFocused();
  await expect(legalName).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByText(errors.required)).toHaveCount(3);
  await expect(page.getByText(counter(1))).toBeVisible();

  const siret = page.getByLabel(text.form.siret);
  await siret.fill('73282932000075');
  await expect(siret).toHaveValue('732 829 320 00075');
  await expect(page.getByText(errors.siretChecksum)).toBeVisible();
  await siret.fill('732829320000749');
  await expect(siret).toHaveValue('732 829 320 00074');
  await expect(page.getByText(errors.siretChecksum)).toBeHidden();

  const apeCode = page.getByLabel(text.form.apeCode);
  await apeCode.fill('107');
  await apeCode.blur();
  await expect(page.getByText(errors.apeCodeFormat)).toBeVisible();
  await expectAccessible(page);
});

test('le brouillon survit à une reconnexion, puis le récapitulatif enregistre la fiche', async ({
  page,
  db,
}) => {
  const email = 'reprise@boulangerie-martin.fr';
  const draftStep = async () => {
    const rows = await db<{ step: string }[]>`
      select d.data->>'step' as step from company_onboarding_drafts d
      join users u on u.company_id = d.company_id where u.email = ${email}`;
    return rows[0]?.step ?? null;
  };
  await startOnboarding(page, email);
  await pickCompany(page, 0);
  await page.getByLabel(text.form.legalName).fill('Boulangerie Martin SARL');
  await continueButton(page).click();
  await expect(page.getByText(counter(2))).toBeVisible();
  // A step change saves the draft right away.
  await expect.poll(draftStep).toBe('address');

  await signOut(page);
  await page.getByLabel(fr.auth.login.email).fill(email);
  await page.getByLabel(fr.auth.login.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('button', { name: fr.auth.login.submit }).click();
  // The log-in goes to the dashboard, whose guard sends an incomplete company to the onboarding.
  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByText(counter(2))).toBeVisible();
  await expect(page.getByLabel(text.form.postalCode)).toHaveValue('69007');
  await page.getByRole('button', { name: text.form.back }).click();
  await expect(page.getByLabel(text.form.legalName)).toHaveValue('Boulangerie Martin SARL');

  await reachSummary(page);
  await expect(page.getByText('732 829 320 00074')).toBeVisible();
  await expect(page.getByText('1,30\u00a0%')).toBeVisible();
  await expect(page.getByText('janvier 2027')).toBeVisible();
  await expectAccessible(page);
  await page
    .getByRole('button', { name: `${text.summary.edit} ${text.sections.identity.title}` })
    .click();
  await expect(page.getByText(counter(1))).toBeVisible();
  await reachSummary(page);

  await page.getByRole('button', { name: text.summary.submit }).click();
  await expect(page).toHaveURL('/onboarding/success');
  await expect(page.getByRole('heading', { level: 1, name: text.success.title })).toBeVisible();
  await expect(
    page.getByText(text.success.description.replace('{legalName}', 'Boulangerie Martin SARL')),
  ).toBeVisible();
  await expectAccessible(page);
  // The saved company deletes the draft.
  expect(await draftStep()).toBeNull();

  // Until the employee list exists, the next step leads to the dashboard.
  await page.getByRole('link', { name: text.success.cta }).click();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  // Back never returns to the stepper nor to the log-in form: both send on to the dashboard.
  await page.goBack();
  await expect(page).toHaveURL('/');
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  // A complete company has nothing left to do in the onboarding.
  await page.goto('/onboarding');
  await expect(page).toHaveURL('/');
});

test('tant que la fiche est incomplète, le tableau de bord renvoie vers l’onboarding', async ({
  page,
}) => {
  await startOnboarding(page, 'garde@boulangerie-martin.fr');
  await page.goto('/');
  await expect(page).toHaveURL('/onboarding');
  await expect(search(page)).toBeVisible();
  // Log-out stays reachable from the onboarding.
  await signOut(page);
});

test('un SIRET déjà pris ramène à l’étape 1, avec le message sous le champ', async ({
  page,
  db,
}) => {
  // Another company already uses the SIRET of MARTIN ET FILS PLOMBERIE.
  const owner = 'proprietaire@plomberie-martin.fr';
  await startOnboarding(page, owner);
  await db`update companies set siret = '55210055400013'
    where id = (select company_id from users where email = ${owner})`;
  await signOut(page);

  await startOnboarding(page, 'doublon@plomberie-martin.fr');
  await pickCompany(page, 1);
  await reachSummary(page);
  await page.getByRole('button', { name: text.summary.submit }).click();

  await expect(page.getByText(counter(1))).toBeVisible();
  await expect(page.getByLabel(text.form.siret)).toBeFocused();
  await expect(page.getByText(errors.siretTaken)).toBeVisible();
});

test('annuaire indisponible : saisie manuelle jusqu’au bout, relue après rechargement', async ({
  page,
  db,
}) => {
  // Another SIRET than the earlier tests of this file: the database is reset per file.
  const email = 'manuel@boulangerie-martin.fr';
  const draftPayroll = async () => {
    const rows = await db<{ step: string; firstPayrollDate: string }[]>`
      select d.data->>'step' as step,
        d.data->'values'->>'firstPayrollDate' as "firstPayrollDate"
      from company_onboarding_drafts d
      join users u on u.company_id = d.company_id where u.email = ${email}`;
    return rows[0] ?? null;
  };
  await startOnboarding(page, email);
  await search(page).fill('indispo');
  await expect(page.getByText(fr.errors.codes.LOOKUP_UNAVAILABLE)).toBeVisible();
  await page.getByRole('button', { name: text.search.manualEntry, exact: true }).click();

  // An invalid SIRET shows its error under the field and keeps the user on step 1.
  await page.getByLabel(text.form.legalName).fill('Boulangerie Martin SARL');
  const siret = page.getByLabel(text.form.siret);
  await siret.fill('44102386000015');
  await page.getByLabel(text.form.apeCode).fill('1071C');
  await continueButton(page).click();
  await expect(siret).toHaveAccessibleDescription(new RegExp(errors.siretChecksum));
  await expect(siret).toBeFocused();
  await expect(page.getByText(counter(1))).toBeVisible();

  await siret.fill('44102386000014');
  await continueButton(page).click();
  await expect(page.getByText(counter(2))).toBeVisible();
  await page.getByLabel(text.form.addressLine1, { exact: true }).fill('12 rue de la République');
  await page.getByLabel(text.form.postalCode).fill('69002');
  await page.getByLabel(text.form.city).fill('Lyon');
  await continueButton(page).click();
  await expect(page.getByText(counter(3))).toBeVisible();
  await page.getByLabel(text.form.atMpRate).fill('1,30');
  await page.getByLabel(text.form.firstPayrollDate).fill('2027-01-01');
  // Values typed within a step are saved after a debounce: wait for the payroll ones.
  await expect.poll(draftPayroll).toEqual({ step: 'payroll', firstPayrollDate: '2027-01-01' });

  // A reload reopens the step reached, with every value typed so far.
  await page.reload();
  await expect(page.getByText(counter(3))).toBeVisible();
  await expect(page.getByLabel(text.form.atMpRate)).toHaveValue('1,30');
  await expect(page.getByLabel(text.form.firstPayrollDate)).toHaveValue('2027-01-01');
  await page.getByRole('button', { name: text.form.back }).click();
  await expect(page.getByLabel(text.form.addressLine1, { exact: true })).toHaveValue(
    '12 rue de la République',
  );
  await expect(page.getByLabel(text.form.city)).toHaveValue('Lyon');
  await page.getByRole('button', { name: text.form.back }).click();
  await expect(page.getByLabel(text.form.legalName)).toHaveValue('Boulangerie Martin SARL');
  await expect(siret).toHaveValue('441 023 860 00014');

  await continueButton(page).click();
  await continueButton(page).click();
  await continueButton(page).click();
  await expect(page.getByRole('heading', { level: 1, name: text.summary.title })).toBeVisible();
  await expect(page.getByText('1,30\u00a0%')).toBeVisible();
  await expect(page.getByText('janvier 2027')).toBeVisible();
  await page.getByRole('button', { name: text.summary.submit }).click();
  await expect(page).toHaveURL('/onboarding/success');
  await expect(page.getByRole('heading', { level: 1, name: text.success.title })).toBeVisible();
  const [company] = await db<{ siret: string; city: string; ape_code: string }[]>`
    select c.siret, c.city, c.ape_code from companies c
    join users u on u.company_id = c.id where u.email = ${email}`;
  expect(company).toEqual({ siret: '44102386000014', city: 'Lyon', ape_code: '1071C' });

  // Until the employee list exists, the next step leads to the dashboard.
  await page.getByRole('link', { name: text.success.cta }).click();
  await expect(page).toHaveURL('/');
});
