import { rm } from 'node:fs/promises';

import { migrateUp, migrationsFolder } from '@payli/db/testing';
import postgres from 'postgres';

import { E2E_DATABASE_NAME, E2E_DATABASE_URL, EMAIL_OUTBOX_DIR } from './env';

/** Marqueur posé sur la base à sa création : seule une base créée ici peut être vidée. */
const MARKER = 'payli-e2e: base jetable créée par les tests E2E';
/** Clé du verrou consultatif qui réserve la base à une seule exécution. */
const LOCK_KEY = 'payli-e2e-run';

/**
 * Crée la base E2E si besoin (avec son marqueur), refuse une base existante non marquée,
 * réserve la base pour cette exécution, puis applique les migrations.
 * Renvoie le teardown qui libère la réservation.
 */
export default async function globalSetup() {
  // URL complète (TLS, options…) : seule la base change, pour se connecter à `postgres`.
  // env.ts garantit l'absence de paramètre `database` qui primerait sur le chemin.
  const adminUrl = new URL(E2E_DATABASE_URL);
  adminUrl.pathname = '/postgres';
  const admin = postgres(adminUrl.toString(), { onnotice: () => undefined });
  try {
    const [existing] = await admin<{ marker: string | null }[]>`
      select shobj_description(oid, 'pg_database') as marker
      from pg_database where datname = ${E2E_DATABASE_NAME}`;
    if (!existing) {
      // Nom validé par env.ts (identifiant Postgres sans guillemets) : sûr à interpoler.
      await admin.unsafe(`create database ${E2E_DATABASE_NAME}`);
      await admin.unsafe(`comment on database ${E2E_DATABASE_NAME} is '${MARKER}'`);
    } else if (existing.marker !== MARKER) {
      throw new Error(
        `La base « ${E2E_DATABASE_NAME} » existe mais n'a pas été créée par les tests E2E : ` +
          `refus de la vider. Supprime-la (elle sera recréée) ou choisis un autre nom.`,
      );
    }
  } finally {
    await admin.end();
  }

  // Connexion gardée ouverte pendant toute l'exécution : elle porte le verrou. Ni
  // l'inactivité ni la durée de vie (30 à 60 min par défaut) ne doivent la recycler, sinon
  // le verrou serait relâché en cours de route : ces options priment sur l'URL et l'env.
  const lock = postgres(E2E_DATABASE_URL, {
    max: 1,
    idle_timeout: null,
    max_lifetime: null,
    onnotice: () => undefined,
  });
  const [row] = await lock<{ acquired: boolean }[]>`
    select pg_try_advisory_lock(hashtext(${LOCK_KEY})) as acquired`;
  if (!row?.acquired) {
    await lock.end();
    throw new Error(`Une autre exécution E2E utilise déjà la base « ${E2E_DATABASE_NAME} ».`);
  }

  try {
    // Once the lock is held: another run's emails are never deleted. Emails of a previous run
    // would answer for this one's addresses.
    await rm(EMAIL_OUTBOX_DIR, { recursive: true, force: true });
    await migrateUp(lock, migrationsFolder);
  } catch (error) {
    await lock.end();
    throw error;
  }

  return async () => {
    await lock.end(); // ferme la session, ce qui libère le verrou
  };
}
