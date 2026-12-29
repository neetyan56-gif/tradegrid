import { SQLiteAsyncDialect } from 'drizzle-orm/sqlite-core';
import type { SQL } from 'drizzle-orm';
const dialect = new SQLiteAsyncDialect();
/** All-or-nothing writes. Drizzle's own D1 batch cannot bind parameters of raw sql`` statements. */
export const batch = (db: D1Database, statements: SQL[]) => db.batch(statements.map(s => {
  const { sql, params } = dialect.sqlToQuery(s);
  return db.prepare(sql).bind(...params);
}));
