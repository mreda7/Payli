// CI : sur une base vide, toutes les up → toutes les down → toutes les up.
import { checkReversible } from '../src/migrations.ts';
import { connect, migrationsFolder } from './connect.ts';

const sql = connect();
try {
  const count = await checkReversible(sql, migrationsFolder);
  process.stdout.write(`${String(count)} migration(s) réversible(s) : up → down → up OK.\n`);
} finally {
  await sql.end();
}
