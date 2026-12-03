/**
 * Environnement E2E : ports et base dédiés, pour ne jamais toucher à la base de dev.
 * E2E_DATABASE_URL peut être surchargée (CI) ; la base est créée si elle n'existe pas.
 */
export const WEB_PORT = 3100;
export const API_PORT = 3101;
export const WEB_URL = `http://localhost:${String(WEB_PORT)}`;
export const API_URL = `http://localhost:${String(API_PORT)}`;
export const E2E_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ?? 'postgres://payli:payli@localhost:5432/payli_e2e';

const url = new URL(E2E_DATABASE_URL);
// postgres-js laisse un paramètre `?database=` remplacer la base du chemin : refusé, sinon
// la base réellement vidée pourrait différer de celle validée ci-dessous.
for (const param of ['database', 'dbname']) {
  if (url.searchParams.has(param)) {
    throw new Error(`E2E_DATABASE_URL ne doit pas contenir de paramètre « ${param} ».`);
  }
}

/** Nom de la base E2E. Il doit finir par `_e2e` : les tests vident ses tables. */
export const E2E_DATABASE_NAME = url.pathname.slice(1);
if (!/^\w+_e2e$/.test(E2E_DATABASE_NAME)) {
  throw new Error(
    `E2E_DATABASE_URL doit viser une base dédiée dont le nom finit par « _e2e » ` +
      `(reçu : « ${E2E_DATABASE_NAME} ») : les tests E2E vident toutes ses tables.`,
  );
}
