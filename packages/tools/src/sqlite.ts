import { DatabaseSync } from 'node:sqlite';

export interface QueryResult {
  columns: string[];
  rows: unknown[][];
  truncated: boolean;
}

const READ_ONLY = /^\s*(select|with|explain)\b/i;

function open(file: string): DatabaseSync {
  return new DatabaseSync(file, { readOnly: true });
}

export function listTables(file: string): Array<{ name: string; rows: number }> {
  const db = open(file);
  try {
    const names = db
      .prepare(
        "select name from sqlite_master where type = 'table' and name not like 'sqlite_%' order by name",
      )
      .all() as Array<{ name: string }>;
    return names.map(({ name }) => ({
      name,
      rows: (
        db.prepare(`select count(*) as c from "${name.replace(/"/g, '""')}"`).get() as { c: number }
      ).c,
    }));
  } finally {
    db.close();
  }
}

/** Read-only: the database is opened read-only and only one SELECT, WITH or EXPLAIN statement is accepted. */
export function queryDatabase(file: string, sql: string, limit = 200): QueryResult {
  const text = sql.trim().replace(/;+\s*$/, '');
  if (!READ_ONLY.test(text) || text.includes(';'))
    throw new Error('Only a single SELECT, WITH or EXPLAIN query can be run here');
  const db = open(file);
  try {
    const statement = db.prepare(text);
    statement.setReturnArrays(true);
    const columns = statement.columns().map((c) => c.name);
    const rows: unknown[][] = [];
    let truncated = false;
    for (const row of statement.iterate() as Iterable<unknown[]>) {
      if (rows.length >= limit) {
        truncated = true;
        break;
      }
      rows.push(row);
    }
    return { columns, rows, truncated };
  } finally {
    db.close();
  }
}
