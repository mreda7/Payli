import type { Page } from '@playwright/test';

import fr from '../messages/fr.json' with { type: 'json' };
import { emailsTo, verificationLink } from './email';
import { expect, test } from './fixtures';

const signUpText = fr.auth.signUp;
const loginText = fr.auth.login;
const checkEmailText = fr.auth.checkEmail;
const verifyText = fr.auth.verifyEmail;
const errors = fr.auth.errors;
const SESSION_COOKIE = '__Secure-better-auth.session_token';

// Each test opens its own account (unique email): no test depends on another one, even when
// Playwright restarts the worker after a failure.
function newAccount(email: string) {
  return {
    name: 'Camille Martin',
    companyName: 'Boulangerie Martin SARL',
    email,
    password: 'pain-au-levain-2026',
  };
}
type Account = ReturnType<typeof newAccount>;

async function fillSignUp(page: Page, values: Account) {
  await page.getByLabel(signUpText.name).fill(values.name);
  await page.getByLabel(signUpText.companyName).fill(values.companyName);
  await page.getByLabel(signUpText.email).fill(values.email);
  await page.getByLabel(signUpText.password, { exact: true }).fill(values.password);
  await page.getByRole('button', { name: signUpText.submit }).click();
}

async function fillLogin(page: Page, email: string, password: string) {
  await page.getByLabel(loginText.email).fill(email);
  await page.getByLabel(loginText.password, { exact: true }).fill(password);
  await page.getByRole('button', { name: loginText.submit }).click();
}

const heading = (page: Page, name: string) => page.getByRole('heading', { level: 1, name });
const dashboardHeading = (page: Page) => heading(page, fr.home.title);
const verifyLogIn = (page: Page) => page.getByRole('main').getByText(verifyText.logIn);

/** Signs up through the page: the "check your inbox" screen shows, no session is open. */
async function signUpThroughPage(page: Page, account: Account) {
  await page.goto('/signup');
  await fillSignUp(page, account);
  await expect(heading(page, checkEmailText.title)).toBeVisible();
}

/** Signs up, then opens the link of the verification email: the account exists, logged out. */
async function createAccount(page: Page, account: Account) {
  await signUpThroughPage(page, account);
  await page.goto(await verificationLink(account.email));
  await expect(heading(page, verifyText.verified.title)).toBeVisible();
}

test('sans session, une page protégée redirige vers la connexion', async ({ page }) => {
  await page.goto('/');
  await expect(page).toHaveURL('/login');
  await expect(heading(page, loginText.title)).toBeVisible();

  await page.goto('/salaries?statut=actif');
  await expect(page).toHaveURL('/login?next=%2Fsalaries%3Fstatut%3Dactif');
});

test('l’inscription affiche les erreurs champ par champ', async ({ page }) => {
  await page.goto('/signup');
  await page.getByRole('button', { name: signUpText.submit }).click();

  await expect(page.getByText(errors.required)).toHaveCount(2);
  await expect(page.getByText(errors.emailInvalid)).toBeVisible();
  await expect(page.getByLabel(signUpText.password, { exact: true })).toHaveAccessibleDescription(
    errors.passwordTooShort,
  );
  await expect(page.getByLabel(signUpText.name)).toHaveAttribute('aria-invalid', 'true');
  await expect(page.getByLabel(signUpText.email)).toHaveAttribute('aria-required', 'true');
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

test('l’inscription n’ouvre pas de session et demande d’ouvrir le lien reçu', async ({ page }) => {
  const account = newAccount('camille@boulangerie-martin.fr');
  await signUpThroughPage(page, account);

  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  // A link has just been sent: the next one waits, the countdown is on the button.
  await expect(page.getByRole('button', { name: checkEmailText.resend })).toBeDisabled();
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    SESSION_COOKIE,
  );
  expect(await verificationLink(account.email)).toMatch(/\/verify-email\?token=/);

  // Back to the form to fix the address: the values are kept.
  await page.getByRole('button', { name: checkEmailText.changeEmail }).click();
  await expect(page.getByLabel(signUpText.email)).toHaveValue(account.email);
  await expect(page.getByLabel(signUpText.companyName)).toHaveValue(account.companyName);
});

test('un e-mail déjà inscrit reçoit la même réponse, et son titulaire est prévenu', async ({
  page,
}) => {
  const account = newAccount('doublon@boulangerie-martin.fr');
  await createAccount(page, account);

  await signUpThroughPage(page, { ...account, name: 'Camille Bis' });

  // Same screen as for a new address; the second email warns the owner, without a link.
  await expect(page.getByText(account.email, { exact: true })).toBeVisible();
  await expect.poll(async () => (await emailsTo(account.email)).length).toBe(2);
  const [, warning] = await emailsTo(account.email);
  expect(warning?.subject).toBe("Tentative d'inscription avec ton adresse e-mail");
  expect(warning?.text).not.toContain('/verify-email');
});

test('la connexion est refusée tant que l’adresse n’est pas confirmée', async ({ page }) => {
  const account = newAccount('attente@boulangerie-martin.fr');
  await signUpThroughPage(page, account);
  await page.goto('/login');
  await fillLogin(page, account.email, account.password);

  // Scoped to the page content: Next's route announcer is an alert too.
  await expect(page.getByRole('main').getByRole('alert')).toHaveText(errors.emailNotVerified);
  await expect(page).toHaveURL('/login');

  // The refused log-in sent a new link: it confirms the address, then log-in works.
  await page.goto(await verificationLink(account.email, 2));
  await expect(heading(page, verifyText.verified.title)).toBeVisible();
  await verifyLogIn(page).click();
  await expect(page).toHaveURL('/login');
  await fillLogin(page, account.email, account.password);
  await expect(dashboardHeading(page)).toBeVisible();
});

test('un lien invalide permet d’en recevoir un nouveau', async ({ page }) => {
  const account = newAccount('lien@boulangerie-martin.fr');
  await signUpThroughPage(page, account);

  await page.goto('/verify-email?token=lien-abime');
  await expect(heading(page, verifyText.invalid.title)).toBeVisible();
  await page.getByRole('button', { name: verifyText.submit }).click();
  await expect(page.getByLabel(verifyText.email)).toHaveAccessibleDescription(errors.emailInvalid);

  await page.getByLabel(verifyText.email).fill(account.email);
  await page.getByRole('button', { name: verifyText.submit }).click();
  await expect(page.getByRole('main').getByText(verifyText.sent)).toBeVisible();

  await page.goto(await verificationLink(account.email, 2));
  await expect(heading(page, verifyText.verified.title)).toBeVisible();
});

test('un mauvais mot de passe est refusé sans dire lequel des deux est faux', async ({ page }) => {
  const account = newAccount('erreur@boulangerie-martin.fr');
  await createAccount(page, account);
  await page.goto('/login');
  await fillLogin(page, account.email, 'mauvais-mot-de-passe');

  await expect(page.getByRole('main').getByRole('alert')).toHaveText(errors.invalidCredentials);
  await expect(page).toHaveURL('/login');
});

test('la connexion ramène à la page demandée', async ({ page }) => {
  const account = newAccount('retour@boulangerie-martin.fr');
  await createAccount(page, account);
  await page.goto('/?vue=paie');
  await expect(page).toHaveURL('/login?next=%2F%3Fvue%3Dpaie');
  await fillLogin(page, account.email, account.password);

  await expect(dashboardHeading(page)).toBeVisible();
  await expect(page).toHaveURL('/?vue=paie');
});

// Full journey on one account, through the UI and the email only. No onboarding yet
// (M1-US1-T4): a confirmed account lands on the dashboard at log-in.
test('parcours complet : inscription, confirmation, connexion, déconnexion puis reconnexion', async ({
  page,
}) => {
  const account = newAccount('parcours@boulangerie-martin.fr');
  await createAccount(page, account);
  await verifyLogIn(page).click();
  await expect(page).toHaveURL('/login');
  await fillLogin(page, account.email, account.password);
  await expect(dashboardHeading(page)).toBeVisible();
  await expect(page).toHaveURL('/');

  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');
  await page.goto('/');
  await expect(page).toHaveURL('/login');

  await fillLogin(page, account.email, account.password);
  await expect(dashboardHeading(page)).toBeVisible();
  await expect(page).toHaveURL('/');
  await page.reload();
  await expect(dashboardHeading(page)).toBeVisible();
});

test('la déconnexion ferme la session et protège à nouveau le tableau de bord', async ({
  page,
}) => {
  const account = newAccount('deconnexion@boulangerie-martin.fr');
  await createAccount(page, account);
  await page.goto('/login');
  await fillLogin(page, account.email, account.password);
  await expect(dashboardHeading(page)).toBeVisible();

  const sessionCookie = (await page.context().cookies()).find(
    (cookie) => cookie.name === SESSION_COOKIE,
  );
  expect(sessionCookie).toBeDefined();

  await page.getByRole('button', { name: fr.nav.signOut }).click();
  await expect(page).toHaveURL('/login');
  expect((await page.context().cookies()).map((cookie) => cookie.name)).not.toContain(
    SESSION_COOKIE,
  );

  await page.goto('/');
  await expect(page).toHaveURL('/login');

  // The session is revoked in the API too: replaying the old cookie does not open it again.
  if (sessionCookie) await page.context().addCookies([sessionCookie]);
  await page.goto('/');
  await expect(page).toHaveURL('/login');
});
