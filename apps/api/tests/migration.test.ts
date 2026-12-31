import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { WRANGLER } from './helpers';

it('upgrades a database that already has businesses and jobs without losing anything', () => {
  const source = fileURLToPath(new URL('../../../packages/database/migrations', import.meta.url));
  const dir = mkdtempSync(join(tmpdir(), 'tradegrid-upgrade-'));
  const d1 = (...args: string[]) => execFileSync(process.execPath, [WRANGLER, 'd1', ...args, '--local'], { cwd: dir, env: { ...process.env, CI: 'true' }, stdio: 'pipe' }).toString();
  const add = (file: string) => copyFileSync(join(source, file), join(dir, 'migrations', file));
  try {
    mkdirSync(join(dir, 'migrations'));
    writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ name: 'upgrade', compatibility_date: '2026-01-01', d1_databases: [{ binding: 'DB', database_name: 'upgrade', database_id: 'upgrade', migrations_dir: 'migrations' }] }));
    const files = readdirSync(source).sort();
    files.filter(f => f < '0006').forEach(add);
    d1('migrations', 'apply', 'DB');
    writeFileSync(join(dir, 'before.sql'), `
      INSERT INTO users(id, email_normalized, display_name) VALUES ('u', 'u@example.com', 'U');
      INSERT INTO workspaces(id, name, trade_id, timezone) VALUES ('a', 'A', 'plumbing', 'UTC'), ('b', 'B', 'hvac', 'UTC');
      INSERT INTO customers(id, workspace_id, name) VALUES ('ca', 'a', 'CA'), ('cb', 'b', 'CB');
      INSERT INTO jobs(id, workspace_id, customer_id, title, status) VALUES ('a1', 'a', 'ca', 'One', 'arrived'), ('b1', 'b', 'cb', 'Other', 'scheduled'), ('a2', 'a', 'ca', 'Two', 'completed');
      INSERT INTO job_costs(id, workspace_id, job_id, category, amount_cents, currency) VALUES ('k', 'a', 'a1', 'material', 500, 'CAD');`);
    d1('execute', 'DB', '--file', 'before.sql');
    files.filter(f => f >= '0006').forEach(add);
    d1('migrations', 'apply', 'DB');
    const rows = (sql: string) => (JSON.parse(d1('execute', 'DB', '--json', '--command', sql)) as { results: unknown[] }[])[0]!.results;
    expect(rows('SELECT id, number, status, priority, hold_state FROM jobs ORDER BY id')).toEqual([
      { id: 'a1', number: 1, status: 'arrived', priority: 'normal', hold_state: null }, { id: 'a2', number: 2, status: 'completed', priority: 'normal', hold_state: null }, { id: 'b1', number: 1, status: 'scheduled', priority: 'normal', hold_state: null }]);
    expect(rows('SELECT amount_cents, quantity_milli FROM job_costs')).toEqual([{ amount_cents: 500, quantity_milli: null }]);
    expect(rows('PRAGMA foreign_key_check')).toEqual([]);
  } finally { rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});
