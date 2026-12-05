/**
 * Environnement E2E : ports et base dédiés, pour ne jamais toucher à la base de dev.
 * E2E_DATABASE_URL peut être surchargée (CI) ; la base est créée si elle n'existe pas.
 * Garde-fous (globalSetup) : seule une base créée par les tests E2E est acceptée, et un
 * verrou empêche deux exécutions simultanées sur la même base.
 */
import { tmpdir } from 'node:os';
import { join } from 'node:path';

export const WEB_PORT = 3100;
export const API_PORT = 3101;
export const WEB_URL = `http://localhost:${String(WEB_PORT)}`;
export const API_URL = `http://localhost:${String(API_PORT)}`;

/**
 * Valide l'URL de la base E2E et renvoie le nom de la base. Refuse :
 * - un nom qui ne finit pas par `_e2e` (minuscules : Postgres replie les identifiants) ;
 * - un paramètre `database` / `dbname`, que postgres-js ferait primer sur le chemin :
 *   la base réellement vidée pourrait alors différer de celle validée.
 */
export function parseE2eDatabaseUrl(raw: string): string {
  const url = new URL(raw);
  for (const param of ['database', 'dbname']) {
    if (url.searchParams.has(param)) {
      throw new Error(`E2E_DATABASE_URL ne doit pas contenir de paramètre « ${param} ».`);
    }
  }
  const name = url.pathname.slice(1);
  // Identifiant Postgres valide sans guillemets (lettre ou _ en tête, 63 octets au plus,
  // sinon tronqué), en minuscules, terminé par _e2e.
  if (!/^[a-z_][a-z0-9_]{0,58}_e2e$/.test(name)) {
    throw new Error(
      `E2E_DATABASE_URL doit viser une base dédiée dont le nom, en minuscules, commence par ` +
        `une lettre, fait au plus 63 caractères et finit par « _e2e » (reçu : « ${name} ») : ` +
        `les tests E2E vident toutes ses tables.`,
    );
  }
  return name;
}

export const E2E_DATABASE_URL =
  process.env['E2E_DATABASE_URL'] ?? 'postgres://payli:payli@localhost:5432/payli_e2e';
export const E2E_DATABASE_NAME = parseE2eDatabaseUrl(E2E_DATABASE_URL);

/**
 * Where the E2E API writes its emails (outbox sender, one JSON file per email): the tests read the
 * verification links there. Emptied by globalSetup.
 */
export const EMAIL_OUTBOX_DIR = join(tmpdir(), 'payli-e2e-email-outbox');
