import { mkdtempSync, rmSync } from 'node:fs';
import { DatabaseSync } from 'node:sqlite';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { listTables, queryDatabase } from './sqlite';

let dir: string;
let file: string;
beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), 'astro-sql-'));
  file = join(dir, 'app.db');
  const db = new DatabaseSync(file);
  db.exec(
    "create table users(id integer primary key, name text); insert into users(name) values ('ann'),('bo'),('cy');",
  );
  db.exec('create table empty(x)');
  db.close();
});
afterEach(() => rmSync(dir, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 }));

describe('listTables', () => {
  it('lists tables with row counts', () => {
    expect(listTables(file)).toEqual([
      { name: 'empty', rows: 0 },
      { name: 'users', rows: 3 },
    ]);
  });
});

describe('queryDatabase', () => {
  it('returns columns and rows', () => {
    expect(queryDatabase(file, 'select id, name from users order by id')).toEqual({
      columns: ['id', 'name'],
      rows: [
        [1, 'ann'],
        [2, 'bo'],
        [3, 'cy'],
      ],
      truncated: false,
    });
  });
  it('caps the number of rows', () => {
    const r = queryDatabase(file, 'select * from users', 2);
    expect(r.rows).toHaveLength(2);
    expect(r.truncated).toBe(true);
  });
  it.each([
    "insert into users(name) values ('x')",
    'delete from users',
    'drop table users',
    'select 1; drop table users',
    'pragma writable_schema=1',
    "attach database 'x.db' as x",
  ])('refuses %s', (sql) => {
    expect(() => queryDatabase(file, sql)).toThrow();
    expect(listTables(file).find((t) => t.name === 'users')?.rows).toBe(3);
  });
  it('allows WITH queries', () => {
    expect(queryDatabase(file, 'with x as (select 1 a) select a from x').rows).toEqual([[1]]);
  });
  it('reports bad SQL readably', () => {
    expect(() => queryDatabase(file, 'select * from nope')).toThrow(/no such table/i);
  });
});
