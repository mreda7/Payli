import type { Page } from '@playwright/test';

import fr from '../messages/fr.json' with { type: 'json' };
import { completeCompany, expect, test } from './fixtures';
import { captureProof } from './proof';

const signUpText = fr.auth.signUp;
const loginText = fr.auth.login;
const errors = fr.auth.errors;

// Each test opens its own account (unique email): no test depends on another one, even when
// Playwright restarts the worker after a failure.
function newAccount(email: string) {
  return {
    name: 'Camille Martin',
    email,
    password: 'pain-au-levain-2026',
  };
}
type Account = ReturnType<typeof newAccount>;

async function fillSignUp(page: Page, values: Account) {
  await page.getByLabel(signUpText.name).fill(values.name);
  await page.getByLabel(signUpText.email).fill(values.email);
  await page.getByLabel(signUpText.password, { exact: true }).fill(values.password);
  await page.getByRole('checkbox', { name: signUpText.terms }).check();
  await page.getByRole('button', { name: signUpText.submit }).click();
}

async function fillLogin(page: Page, email: string, password: string) {
  await page.getByLabel(loginText.email).fill(email);
  await page.getByLabel(loginText.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: loginText.submit }).click();
}

const dashboardHeading = (page: Page) =>
  page.getByRole('heading', { level: 1, name: fr.home.title });

/** The first screen of the onboarding, where a company without legal data always lands. */
async function expectOnboarding(page: Page) {
  await expect(page).toHaveURL('/onboarding');
  await expect(page.getByRole('combobox', { name: fr.onboarding.search.label })).toBeVisible();
}

/** Signs up through the page, then drops the session cookie: the account exists, logged out. */
async function createAccount(page: Page, account: Account) {
  await page.goto('/signup');
  await fillSignUp(page, account);
  await expectOnboarding(page);
  await page.context().clearCookies();
}

test('sans session, une page protégée redirige vers la connexion', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(page.getByRole('heading', { level: 1, name: loginText.title })).toBeVisible();
  await captureProof(page, 'login', 'Log in');

  await page.goto('/salaries?statut=actif');
  await expect(page).toHaveURL('/login?next=%2Fsalaries%3Fstatut%3Dactif');
});

test('après l’inscription, Retour ne repasse pas par les pages de connexion', async ({ page }) => {
  await page.goto('/login');
  await page.getByRole('link', { name: loginText.signUp }).click();
  await expect(page).toHaveURL('/signup');
  await captureProof(page, 'signup', 'Sign up');
  await page.getByRole('link', { name: signUpText.logIn }).click();
  await expect(page).toHaveURL('/login');
  await page.getByRole('link', { name: loginText.signUp }).click();
  await fillSignUp(page, newAccount('retour-inscription@boulangerie-martin.fr'));
  await expectOnboarding(page);

  // The log-in and sign-up pages share one history entry, which the onboarding replaced.
  await page.goBack();
  await expect(page).toHaveURL('about:blank');
});

test('l’inscription affiche les erreurs champ par champ', async ({ page }) => {
  await page.goto('/signup');
  await page.getByRole('checkbox', { name: signUpText.terms }).check();
  await page.getByRole('button', { name: signUpText.submit }).click();

  await expect(page.getByText(errors.required)).toHaveCount(1);
  await expect(page.getByText(errors.emailInvalid)).toBeVisible();
  await expect(page.getByLabel(signUpText.password, { exact: true })).toHaveAccessibleDescription(
    errors.passwordTooShort,
  );
  await expect(page.getByLabel(signUpText.name)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(signUpText.email)).toHaveAttribute('aria-required', 'true');
  await expect(page).toHaveURL('/signup');
});

test('l’inscription demande d’accepter les conditions', async ({ page }) => {
  const account = newAccount('conditions@boulangerie-martin.fr');
  await page.goto('/signup');
  await page.getByLabel(signUpText.name).fill(account.name);
  await page.getByLabel(signUpText.email).fill(account.email);
  await page.getByLabel(signUpText.password, { exact: true }).fill(account.password);
  await page.getByRole('button', { name: signUpText.submit }).click();

  const terms = page.getByRole('checkbox', { name: signUpText.terms });
  await expect(terms).toHaveAccessibleDescription(signUpText.termsRequired);
  await expect(terms).toHaveAttribute('aria-invalid', 'true');
  await expect(page).toHaveURL('/signup');
});

test('le mot de passe peut être affiché puis masqué', async ({ page }) => {
  await page.goto('/login');
  const password = page.getByLabel(loginText.password, { exact: true });
  const toggle = page.getByRole('button', { name: fr.auth.field.showPassword });
  await password.fill('pain-au-levain-2026');
  await expect(password).toHaveAttribute('type', 'password');

  await toggle.click();
  await expect(password).toHaveAttribute('type', 'text');
  await expect(toggle).toHaveAttribute('aria-pressed', 'true');

  await toggle.click();
  await expect(password).toHaveAttribute('type', 'password');
  await expect(toggle).toHaveAttribute('aria-pressed', 'false');
});

test('l’inscription ouvre la session et mène à l’onboarding', async ({ page }) => {
  await page.goto('/signup');
  // Name, email and password only: the legal name is asked by the onboarding.
  await expect(page.getByLabel(/raison sociale|entreprise/i)).toHaveCount(0);
  await fillSignUp(page, newAccount('camille@boulangerie-martin.fr'));

  await expectOnboarding(page);
  // The session survives a reload: the cookie is set on the web origin.
  await page.reload();
  await expectOnboarding(page);
});

test('un e-mail déjà inscrit est signalé sous le champ e-mail', async ({ page }) => {
  const account = newAccount('doublon@boulangerie-martin.fr');
  await createAccount(page, account);
  await page.goto('/signup');
  await fillSignUp(page, { ...account, name: 'Camille Bis' });

  await expect(page.getByLabel(signUpText.email)).toHaveAccessibleDescription(errors.emailTaken);
  await expect(page).toHaveURL('/signup');
});

test('un mauvais mot de passe est refusé sans dire lequel des deux est faux', async ({ page }) => {
  const account = newAccount('erreur@boulangerie-martin.fr');
  await createAccount(page, account);
  await page.goto('/login');
  await fillLogin(page, account.email, 'mauvais-mot-de-passe');

  // Scoped to the page content: Next's route announcer is an alert too.
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(errors.invalidCredentials);
  await expect(page).toHaveURL('/login');
});

test('la connexion ramène à la page demandée', async ({ page, db }) => {
  const account = newAccount('retour@boulangerie-martin.fr');
  await createAccount(page, account);
  await completeCompany(db, account.email);
  await page.goto('/?vue=paie');
  await expect(page).toHaveURL('/login?next=%2F%3Fvue%3Dpaie');
  await fillLogin(page, account.email, account.password);

  await expect(dashboardHeading(page)).toBeVisible();
  await expect(page).toHaveURL('/?vue=paie');
});

// Full journey on one account, through the UI only. Its company is never completed: every
// landing is the onboarding (the onboarding E2E covers the dashboard after it).
test('parcours complet : inscription, déconnexion puis reconnexion', async ({ page }) => {
  const account = newAccount('parcours@boulangerie-martin.fr');
  await page.goto('/signup');
  await fillSignUp(page, account);
  await expectOnboarding(page);

  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');
  await page.goto('/');
  await expect(page).toHaveURL('/login');

  await fillLogin(page, account.email, account.password);
  await expectOnboarding(page);
  // Back never reopens the log-in form of a session already open.
  await page.goBack();
  await expectOnboarding(page);
  await page.reload();
  await expectOnboarding(page);
});

test('la déconnexion ferme la session et protège à nouveau le tableau de bord', async ({
  page,
}) => {
  await page.goto('/signup');
  await fillSignUp(page, newAccount('deconnexion@boulangerie-martin.fr'));
  await expectOnboarding(page);

  const sessionCookie = (await page.context().cookies()).find(
    (cookie) => cookie.name === '__Secure-better-auth.session_token',
  );
  expect(sessionCookie).toBeDefined();

  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    '__Secure-better-auth.session_token',
  );

  await page.goto('/');
  await expect(page).toHaveURL('/login');

  // The session is revoked in the API too: replaying the old cookie does not open it again.
  if (sessionCookie) await page.context().addCookies([sessionCookie]);
  await page.goto('/');
  await expect(page).toHaveURL('/login');
});
