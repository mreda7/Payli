/**
 * Employee list (M2-US1-T5): table, search by name, pagination, active / archived filter, masked
 * NIR. Every company, name and NIR here is fictitious; employees are seeded in the database.
 */
import type { Page } from '@playwright/test';
import type { Sql } from 'postgres';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, seedEmployees, test } from './fixtures';

const text = fr.employees.list;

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

/** Opens the list from the side menu. */
async function openList(page: Page) {
  await page.goto('/');
  await page.getByRole('link', { name: fr.nav.employees }).click();
  await expect(page).toHaveURL('/employees');
  await expect(page.getByRole('heading', { level: 1, name: text.title })).toBeVisible();
}

/** Body rows of the table: the header row holds column headers, not cells. */
const rows = (page: Page) => page.getByRole('row').filter({ has: page.getByRole('cell') });
const search = (page: Page) => page.getByRole('searchbox', { name: text.search });
const tab = (page: Page, name: string) => page.getByRole('tab', { name });
const summary = (current: number, total: number) =>
  text.pagination.summary.replace('{page}', String(current)).replace('{pageCount}', String(total));

test('une entreprise sans salarié voit la liste vide et le bouton pour en ajouter', async ({
  page,
  db,
}) => {
  await signUp(page, db, 'vide@boulangerie-martin.fr');
  await openList(page);

  await expect(page.getByText(text.empty.title)).toBeVisible();
  await expect(page.getByRole('link', { name: text.add })).toHaveAttribute(
    'href',
    '/employees/new',
  );
  await expect(rows(page)).toHaveCount(0);
});

test('la table montre emploi, statut, contrat, date d’entrée et le NIR masqué', async ({
  page,
  db,
}) => {
  const email = 'table@boulangerie-martin.fr';
  await signUp(page, db, email);
  const [lea] = await seedEmployees(db, email, [
    {
      lastName: 'Durand',
      firstName: 'Léa',
      jobTitle: 'Vendeuse',
      status: 'non_cadre',
      contractType: 'CDD',
      hireDate: '2024-09-02',
    },
  ]);
  await openList(page);

  for (const column of Object.values(text.columns)) {
    await expect(page.getByRole('columnheader', { name: column })).toBeVisible();
  }
  await expect(rows(page)).toHaveCount(1);
  const row = rows(page).first();
  await expect(row).toContainText('Durand');
  await expect(row).toContainText('Léa');
  await expect(row).toContainText('Vendeuse');
  await expect(row).toContainText(fr.employees.form.statuses.nonCadre);
  await expect(row).toContainText(fr.employees.form.contractTypes.cdd);
  await expect(row).toContainText('02/09/2024');
  await expect(row).toContainText(`••••••••••${lea?.nir.slice(-5) ?? ''}`);
  // The full NIR never reaches the page.
  await expect(page.getByText(lea?.nir ?? '')).toHaveCount(0);
  expect(await page.content()).not.toContain(lea?.nir ?? '');
});

test('la recherche par nom filtre la liste sans écrire le nom dans l’URL', async ({ page, db }) => {
  const email = 'recherche@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [
    { lastName: 'Durand', firstName: 'Léa' },
    { lastName: 'Bernard', firstName: 'Paul' },
    { lastName: 'Petit', firstName: 'Chloé' },
  ]);
  await openList(page);
  await expect(rows(page)).toHaveCount(3);

  await search(page).fill('dura');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Durand');
  // A person's name stays out of the history and the access logs.
  expect(page.url()).not.toMatch(/dura/i);

  await search(page).fill('Chloé Petit');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Petit');

  await search(page).fill('Zoé');
  await expect(page.getByText(text.empty.search)).toBeVisible();
  await expect(rows(page)).toHaveCount(0);

  await search(page).fill('');
  await expect(rows(page)).toHaveCount(3);
});

test('la liste se pagine par 20 et garde la page dans l’URL', async ({ page, db }) => {
  const email = 'pagination@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(
    db,
    email,
    Array.from({ length: 21 }, (_, index) => ({
      lastName: `Martin-${String(index + 1).padStart(2, '0')}`,
      firstName: 'Alex',
    })),
  );
  await openList(page);

  const pagination = page.getByRole('navigation', { name: text.pagination.label });
  await expect(rows(page)).toHaveCount(20);
  await expect(page.getByText('Martin-21')).toHaveCount(0);
  await expect(pagination).toContainText(summary(1, 2));

  await pagination.getByRole('link', { name: text.pagination.next }).click();
  await expect(page).toHaveURL('/employees?page=2');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Martin-21');
  await expect(pagination).toContainText(summary(2, 2));

  await page.reload();
  await expect(rows(page)).toHaveCount(1);

  await pagination.getByRole('link', { name: text.pagination.previous }).click();
  await expect(page).toHaveURL('/employees');
  await expect(rows(page)).toHaveCount(20);
});

test('le filtre sépare les salariés actifs des archivés', async ({ page, db }) => {
  const email = 'filtre@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [
    { lastName: 'Durand', firstName: 'Léa' },
    { lastName: 'Bernard', firstName: 'Paul', archived: true },
  ]);
  await openList(page);

  await expect(tab(page, text.filter.active)).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Durand');

  await tab(page, text.filter.archived).click();
  await expect(page).toHaveURL('/employees?archived=true');
  await expect(tab(page, text.filter.archived)).toHaveAttribute('aria-selected', 'true');
  await expect(rows(page)).toHaveCount(1);
  await expect(rows(page).first()).toContainText('Bernard');

  await page.reload();
  await expect(rows(page).first()).toContainText('Bernard');

  await tab(page, text.filter.active).click();
  await expect(page).toHaveURL('/employees');
  await expect(rows(page).first()).toContainText('Durand');
});

test('une recherche lancée depuis la page 2 repart de la page 1', async ({ page, db }) => {
  const email = 'recherche-page2@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(
    db,
    email,
    Array.from({ length: 21 }, (_, index) => ({
      lastName: `Martin-${String(index + 1).padStart(2, '0')}`,
      firstName: 'Alex',
    })),
  );
  await page.goto('/employees?page=2');
  await expect(rows(page)).toHaveCount(1);

  // Arguments of the list Server Action calls made from here on.
  const calls: string[] = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.headers()['next-action'] !== undefined) {
      calls.push(request.postData() ?? '');
    }
  });

  await search(page).fill('Martin-0');
  await expect(page).toHaveURL('/employees');
  await expect(rows(page)).toHaveCount(9);
  await expect(rows(page).first()).toContainText('Martin-01');
  // Typing never reloads the unfiltered list before the search applies.
  expect(calls.length).toBeGreaterThan(0);
  expect(calls.filter((body) => body.includes('"q":""'))).toEqual([]);
});

test('après déconnexion, un autre compte ne voit jamais la liste du précédent', async ({
  page,
  db,
}) => {
  // Company B, with no employee, signed out at once.
  const other = 'autre-compte@boulangerie-martin.fr';
  await signUp(page, db, other);
  await page.goto('/');
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');

  // Company A opens its list, then signs out without reloading the page.
  const email = 'premier-compte@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa' }]);
  await openList(page);
  await expect(rows(page)).toHaveCount(1);
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');

  // B signs in in the same tab and opens the list through the menu: no full page load.
  await page.getByLabel(fr.auth.login.email).fill(other);
  await page.getByLabel(fr.auth.login.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('button', { name: fr.auth.login.submit }).click();
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  await page.getByRole('link', { name: fr.nav.employees }).click();
  await expect(page.getByText(text.empty.title)).toBeVisible();
  await expect(page.getByText('Durand')).toHaveCount(0);
});

test('un onglet resté ouvert ne montre pas la liste du compte précédent', async ({
  page,
  context,
  db,
}) => {
  // Company B, with no employee, signed out at once.
  const other = 'autre-onglet@boulangerie-martin.fr';
  await signUp(page, db, other);
  await page.goto('/');
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');

  // Company A opens its list in the first tab.
  const email = 'premier-onglet@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa' }]);
  await openList(page);
  await expect(rows(page)).toHaveCount(1);

  // In a second tab, A signs out and B signs in: the cookie now belongs to B.
  const tab = await context.newPage();
  await tab.goto('/');
  await tab.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(tab).toHaveURL('/login');
  await tab.getByLabel(fr.auth.login.email).fill(other);
  await tab.getByLabel(fr.auth.login.password, { exact: true }).fill('pain-au-levain-2026');
  await tab.getByRole('button', { name: fr.auth.login.submit }).click();
  await expect(tab.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();

  // Back in the first tab, the list is opened again through the menu, without a page load.
  await page.getByRole('link', { name: fr.nav.dashboard }).click();
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  await page.getByRole('link', { name: fr.nav.employees }).click();
  await expect(page.getByText(text.empty.title)).toBeVisible();
  await expect(page.getByText('Durand')).toHaveCount(0);
});

test('après un changement de compte dans un autre onglet, le filtre ne garde pas les lignes précédentes', async ({
  page,
  context,
  db,
}) => {
  // Company B, with no employee, signed out at once.
  const other = 'filtre-onglet-b@boulangerie-martin.fr';
  await signUp(page, db, other);
  await page.goto('/');
  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');

  // Company A opens its list in the first tab.
  const email = 'filtre-onglet-a@boulangerie-martin.fr';
  await signUp(page, db, email);
  await seedEmployees(db, email, [{ lastName: 'Durand', firstName: 'Léa' }]);
  await openList(page);
  await expect(rows(page)).toHaveCount(1);

  // In a second tab, A signs out and B signs in.
  const tab = await context.newPage();
  await tab.goto('/');
  await tab.getByRole('button', { name: fr.nav.signOut }).click();
  await tab.getByLabel(fr.auth.login.email).fill(other);
  await tab.getByLabel(fr.auth.login.password, { exact: true }).fill('pain-au-levain-2026');
  await tab.getByRole('button', { name: fr.auth.login.submit }).click();
  await expect(tab.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
  await tab.close();

  // The first tab changes its filter; B's list answers slowly, A's rows never show meanwhile.
  await page.route('**/employees**', async (route) => {
    if (route.request().method() === 'POST') await new Promise((done) => setTimeout(done, 1_500));
    await route.continue();
  });
  await page.getByRole('tab', { name: text.filter.archived }).click();
  await expect(page).toHaveURL('/employees?archived=true');
  await expect(page.getByText('Durand')).toHaveCount(0, { timeout: 1_000 });
  await expect(page.getByText(text.empty.archived)).toBeVisible();
});
