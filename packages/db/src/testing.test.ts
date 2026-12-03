import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import postgres from 'postgres';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { truncateAll } from './testing.ts';

describe('truncateAll', () => {
  const pg = new PGlite();
  const server = new PGLiteSocketServer({ db: pg, host: '127.0.0.1', port: 0, maxConnections: 5 });
  let sql: postgres.Sql;

  beforeAll(async () => {
    await server.start();
    sql = postgres(`postgres://postgres@${server.getServerConn()}/postgres`, {
      max: 1,
      onnotice: () => undefined,
    });
  });

  afterAll(async () => {
    await sql.end();
    await server.stop();
    await pg.close();
  });

  it('ne fait rien sans table', async () => {
    await expect(truncateAll(sql)).resolves.toBeUndefined();
  });

  it('vide les tables liées par clé étrangère et remet les séquences à zéro', async () => {
    await sql`create table company (id serial primary key, name text)`;
    await sql`create table employee (id serial primary key, company_id int references company(id))`;
    await sql`insert into company (name) values ('A'), ('B')`;
    await sql`insert into employee (company_id) values (1), (2)`;

    await truncateAll(sql);

    const [counts] = await sql<{ companies: number; employees: number }[]>`
      select (select count(*)::int from company) as companies,
             (select count(*)::int from employee) as employees`;
    expect(counts).toEqual({ companies: 0, employees: 0 });
    const [row] = await sql<{ id: number }[]>`insert into company (name) values ('C') returning id`;
    expect(row?.id).toBe(1);
  });
});
