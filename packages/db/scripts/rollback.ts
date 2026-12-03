// pnpm db:rollback           → annule la dernière migration appliquée
// pnpm db:rollback --to N    → garde les N premières migrations (--to 0 annule tout)
import { parseArgs } from 'node:util';

import { rollback } from '../src/migrations.ts';
import { connect, migrationsFolder } from './connect.ts';

const { values } = parseArgs({ options: { to: { type: 'string' } } });
const to = values.to === undefined ? undefined : Number(values.to);
if (to !== undefined && (!Number.isInteger(to) || to < 0)) {
  throw new Error(`--to attend un entier positif ou nul, reçu « ${String(values.to)} »`);
}

const sql = connect();
try {
  const reverted = await rollback(sql, migrationsFolder, { to });
  process.stdout.write(
    reverted.length === 0
      ? 'Aucune migration à annuler.\n'
      : `Migrations annulées : ${reverted.join(', ')}\n`,
  );
} finally {
  await sql.end();
}
