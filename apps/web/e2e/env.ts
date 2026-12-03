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
