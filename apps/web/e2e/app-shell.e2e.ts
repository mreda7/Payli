import AxeBuilder from '@axe-core/playwright';
import type { Page } from '@playwright/test';
import type { Sql } from 'postgres';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, test } from './fixtures';

const header = fr.shell.header;
const commands = fr.shell.commands;

/** Signs up through the page, completes the company in the database, opens the dashboard. */
async function openDashboard(page: Page, db: Sql, email: string) {
  await page.goto('/signup');
  await page.getByLabel(fr.auth.signUp.name).fill('Camille Martin');
  await page.getByLabel(fr.auth.signUp.email).fill(email);
  await page.getByLabel(fr.auth.signUp.password, { exact: true }).fill('pain-au-levain-2026');
  await page.getByRole('checkbox', { name: fr.auth.signUp.terms }).check();
  await page.getByRole('button', { name: fr.auth.signUp.submit }).click();
  await expect(page).toHaveURL('/onboarding');
  await completeCompany(db, email);
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1, name: fr.home.title })).toBeVisible();
}

const commandMenu = (page: Page) => page.getByRole('dialog', { name: commands.title });
const commandInput = (page: Page) => page.getByRole('combobox', { name: commands.placeholder });

test('⌘K ouvre le menu de commandes, qui filtre sans accents et ouvre la page choisie', async ({
  page,
  db,
}) => {
  await openDashboard(page, db, 'commandes@boulangerie-martin.fr');

  await page.keyboard.press('ControlOrMeta+k');
  await expect(commandMenu(page)).toBeVisible();
  await expect(commandInput(page)).toBeFocused();

  // A page that does not exist yet is listed, marked, and cannot be chosen.
  await commandInput(page).fill('salaries');
  const employees = page.getByRole('option', { name: fr.nav.employees });
  await expect(employees).toHaveAttribute('aria-disabled', 'true');
  await expect(employees).toContainText(commands.soon);

  await commandInput(page).fill('zzz');
  await expect(page.getByText(commands.empty.replace('{query}', 'zzz'))).toBeVisible();

  await commandInput(page).fill('tableau');
  await expect(page.getByRole('option', { name: fr.nav.dashboard })).toHaveAttribute(
    'aria-selected',
    'true',
  );
  await page.keyboard.press('Enter');
  await expect(commandMenu(page)).toBeHidden();
  await expect(page).toHaveURL('/');
});

test('la barre de recherche ouvre le menu, Échap le ferme', async ({ page, db }) => {
  await openDashboard(page, db, 'recherche@boulangerie-martin.fr');

  await page.getByRole('button', { name: header.search }).click();
  await expect(commandMenu(page)).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(commandMenu(page)).toBeHidden();
});

test('les notifications, vides, et « Lancer la paie », pas encore disponible', async ({
  page,
  db,
}) => {
  await openDashboard(page, db, 'notifications@boulangerie-martin.fr');

  await page.getByRole('button', { name: header.notifications.label }).click();
  await expect(page.getByText(header.notifications.empty)).toBeVisible();
  await page.keyboard.press('Escape');

  await expect(page.getByRole('button', { name: header.runPayroll })).toBeDisabled();
});

test('« [ » réduit puis agrandit le menu latéral, sauf pendant la saisie', async ({ page, db }) => {
  await openDashboard(page, db, 'menu@boulangerie-martin.fr');
  const sidebar = fr.shell.sidebar;

  await expect(page.getByRole('button', { name: sidebar.collapse })).toHaveAttribute(
    'aria-expanded',
    'true',
  );
  await page.keyboard.press('[');
  await expect(page.getByRole('button', { name: sidebar.expand })).toHaveAttribute(
    'aria-expanded',
    'false',
  );
  await page.keyboard.press('[');
  await expect(page.getByRole('button', { name: sidebar.collapse })).toBeVisible();

  // Typed in a field, the key stays a character.
  await page.keyboard.press('ControlOrMeta+k');
  await commandInput(page).press('[');
  await expect(commandInput(page)).toHaveValue('[');
  await page.keyboard.press('Escape');
  await expect(page.getByRole('button', { name: sidebar.collapse })).toBeVisible();
});

test('le tableau de bord, menu et barre compris, n’a aucune violation axe', async ({
  page,
  db,
}) => {
  await openDashboard(page, db, 'axe-shell@boulangerie-martin.fr');
  const { violations } = await new AxeBuilder({ page }).analyze();
  expect(violations).toEqual([]);
});
