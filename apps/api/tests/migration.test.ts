import { execFileSync } from 'node:child_process';
import { copyFileSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { expect, it } from 'vitest';
import { getPlatformProxy } from 'wrangler';
import { ORIGIN, register, send, WRANGLER } from './helpers';

const source = fileURLToPath(new URL('../../../packages/database/migrations', import.meta.url));
const files = readdirSync(source).sort();

it('keeps every migration after the live one additive, with its own number', () => {
  const numbers = files.map(f => f.slice(0, 4));
  expect(numbers).toEqual([...new Set(numbers)]);
  expect(files.filter(f => f > '0007')).toHaveLength(6);
  for (const file of files.filter(f => f > '0007')) {
    const statements = readFileSync(join(source, file), 'utf8').replace(/--.*$/gm, '').split(';').map(s => s.trim()).filter(Boolean);
    expect(statements.filter(s => !/^(CREATE TABLE|CREATE (UNIQUE )?INDEX|ALTER TABLE \w+ ADD COLUMN)\s/i.test(s)), file).toEqual([]);
  }
});

it('brings a database like the live one from 0006 to the newest version with every record intact', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'tradegrid-release-'));
  const config = join(dir, 'wrangler.json');
  const migrate = (wanted: (file: string) => boolean) => {
    files.filter(wanted).forEach(f => copyFileSync(join(source, f), join(dir, 'migrations', f)));
    execFileSync(process.execPath, [WRANGLER, 'd1', 'migrations', 'apply', 'DB', '--local'], { cwd: dir, env: { ...process.env, CI: 'true' }, stdio: 'pipe' });
  };
  const open = () => getPlatformProxy<{ DB: D1Database }>({ configPath: config, persist: { path: join(dir, '.wrangler', 'state', 'v3') } });
  type Row = Record<string, unknown>;
  const snapshot = async (db: D1Database) => {
    const { results: tables } = await db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT GLOB 'sqlite_*' AND name NOT GLOB '_cf_*' AND name <> 'd1_migrations' ORDER BY name").all<{ name: string }>();
    const all: Record<string, Row[]> = {};
    for (const { name } of tables) all[name] = (await db.prepare(`SELECT * FROM "${name}" ORDER BY rowid`).all<Row>()).results;
    return all;
  };
  let proxy: Awaited<ReturnType<typeof open>> | undefined;
  try {
    mkdirSync(join(dir, 'migrations'));
    writeFileSync(config, JSON.stringify({ name: 'release', compatibility_date: '2026-01-01', d1_databases: [{ binding: 'DB', database_name: 'release', database_id: 'release', migrations_dir: 'migrations' }] }));
    migrate(f => f < '0007');
    proxy = await open();
    // One business with real work and with the sample data that version 0006 wrote, and a second business beside it.
    const sample = (kind: string, n: number) => `sample-a-${kind}-${n}`;
    await proxy.env.DB.batch(`
      INSERT INTO users(id, email_normalized, display_name) VALUES ('boss', 'boss@example.com', 'Boss'), ('other', 'other@example.com', 'Other');
      INSERT INTO auth_identities(id, user_id, issuer, subject) VALUES ('i1', 'boss', 'https://issuer.example/', 'subject-1');
      INSERT INTO workspaces(id, name, trade_id, timezone, currency) VALUES ('a', 'Alpha', 'plumbing', 'America/Toronto', 'CAD'), ('b', 'Beta', 'hvac', 'UTC', 'CAD');
      INSERT INTO memberships(id, workspace_id, user_id, role) VALUES ('m1', 'a', 'boss', 'owner'), ('m2', 'b', 'other', 'owner');
      INSERT INTO invitations(id, workspace_id, email_normalized, role, token_hash, expires_at) VALUES ('inv', 'a', 'new@example.com', 'employee', 'hash', '2030-01-01T00:00:00Z');
      INSERT INTO business_profiles(id, workspace_id, public_name, service_area) VALUES ('p1', 'a', 'Alpha', 'Toronto');
      INSERT INTO subscriptions(id, workspace_id, plan_id, status, period_start, period_end) VALUES ('s1', 'a', 'essential', 'demo', '2026-12-01', '2027-12-01'), ('s2', 'b', 'free', 'demo', '2026-12-01', '2027-12-01');
      INSERT INTO workspace_features(id, workspace_id, feature_id, enabled) VALUES ('w1', 'a', 'receptionist', 1), ('w2', 'a', 'invoice', 1);
      INSERT INTO ai_credit_periods(id, workspace_id, period_start, period_end, granted, reserved, spent) VALUES ('c1', 'a', '2026-12-01', '2027-01-01', 1480, 20, 30);
      INSERT INTO ai_allocations(id, workspace_id, period_id, feature_id, allocated) VALUES ('l1', 'a', 'c1', 'receptionist', 700), ('l2', 'a', 'c1', 'invoice', 400);
      INSERT INTO ai_credit_ledger(id, workspace_id, period_id, event_key, event_type, credit_amount) VALUES ('g1', 'a', 'c1', 'grant:c1', 'grant', 1480);
      INSERT INTO customers(id, workspace_id, name, email, notes) VALUES ('cu', 'a', 'Real Customer', 'real@example.com', 'Keep me'), ('${sample('customer', 1)}', 'a', 'Bob Sample', 'bob@example.com', NULL);
      INSERT INTO customer_addresses(id, workspace_id, customer_id, address_line, city, country) VALUES ('ad', 'a', 'cu', '1 Real Street', 'Toronto', 'CA'), ('${sample('address', 1)}', 'a', '${sample('customer', 1)}', '12 Sample Lane', 'Sampleton', 'CA');
      INSERT INTO requests(id, workspace_id, source, description, status) VALUES ('r1', 'a', 'phone', 'Old request', 'new');
      INSERT INTO jobs(id, workspace_id, number, customer_id, address_id, title, status, hold_state, priority) VALUES ('j1', 'a', 1, 'cu', 'ad', 'Real job', 'completed', NULL, 'high'), ('j2', 'a', 2, 'cu', 'ad', 'Waiting job', 'scheduled', 'on_hold', 'normal'), ('${sample('job', 1)}', 'a', 3, '${sample('customer', 1)}', '${sample('address', 1)}', 'Sample job', 'completed', NULL, 'low');
      INSERT INTO job_assignments(id, workspace_id, job_id, membership_id) VALUES ('as', 'a', 'j1', 'm1'), ('${sample('assignment', 1)}', 'a', '${sample('job', 1)}', 'm1');
      INSERT INTO job_status_events(id, workspace_id, job_id, actor_user_id, status) VALUES ('ev', 'a', 'j1', 'boss', 'completed'), ('${sample('event', 1)}', 'a', '${sample('job', 1)}', 'boss', 'completed');
      INSERT INTO job_notes(id, workspace_id, job_id, author_user_id, body) VALUES ('no', 'a', 'j1', 'boss', 'Real note'), ('${sample('note', 1)}', 'a', '${sample('job', 1)}', 'boss', 'Sample note');
      INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) VALUES ('wa', 'a', 'm1', 4200, 'CAD', '2026-01-01');
      INSERT INTO job_costs(id, workspace_id, job_id, category, amount_cents, currency, quantity_milli, unit_cents) VALUES ('k1', 'a', 'j1', 'material', 2500, 'CAD', 2000, 1250), ('${sample('cost', 1)}', 'a', '${sample('job', 1)}', 'mileage', 1800, 'CAD', NULL, NULL);
      INSERT INTO invoices(id, workspace_id, job_id, customer_id, number, status, currency, subtotal_cents, tax_cents, total_cents) VALUES ('in', 'a', 'j1', 'cu', 'INV-1', 'partially_paid', 'CAD', 10000, 1300, 11300), ('${sample('invoice', 1)}', 'a', '${sample('job', 1)}', '${sample('customer', 1)}', 'SAMPLE-1', 'paid', 'CAD', 5000, 0, 5000);
      INSERT INTO invoice_items(id, workspace_id, invoice_id, description, quantity_milli, unit_cents) VALUES ('it', 'a', 'in', 'Work', 1000, 10000);
      INSERT INTO payments(id, workspace_id, invoice_id, amount_cents, currency, status) VALUES ('pa', 'a', 'in', 4000, 'CAD', 'succeeded'), ('${sample('payment', 1)}', 'a', '${sample('invoice', 1)}', 5000, 'CAD', 'succeeded');
      INSERT INTO notifications(id, workspace_id, user_id, kind, body) VALUES ('nt', 'a', 'boss', 'job_assigned', 'You were assigned');
      INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) VALUES ('au', 'a', 'boss', 'job.created', 'job', 'j1')`
      .split(/;\n/).map(s => proxy!.env.DB.prepare(s)));
    const before = await snapshot(proxy.env.DB);
    await proxy.dispose();

    migrate(f => f > '0007');
    proxy = await open();
    const { DB } = proxy.env;
    const after = await snapshot(DB);
    // Every table, row and value from before is still there. New columns only add to a row.
    for (const [table, rows] of Object.entries(before)) expect(after[table], table).toEqual(rows.map(row => expect.objectContaining(row)));
    expect((await DB.prepare('PRAGMA foreign_key_check').all()).results).toEqual([]);

    // The new version then works on it: the owner sees the old money, and only the sample records go.
    const env = { DB, APP_ORIGIN: ORIGIN, AUTH_MODE: 'demo' } as Parameters<typeof send>[0];
    const { cookie, id } = await register(env, 'Returning owner');
    await DB.prepare("UPDATE memberships SET user_id = ? WHERE id = 'm1'").bind(id).run();
    const { items } = await (await send(env, '/workspaces/a/invoices', { cookie })).json<{ items: { number: string; total_cents: number; paid_cents: number }[] }>();
    expect(items.map(({ number, total_cents, paid_cents }) => ({ number, total_cents, paid_cents }))).toEqual(expect.arrayContaining([{ number: 'INV-1', total_cents: 11300, paid_cents: 4000 }, { number: 'SAMPLE-1', total_cents: 5000, paid_cents: 5000 }]));
    expect((await send(env, '/workspaces/a/sample-data', { cookie, method: 'DELETE' })).status).toBe(200);
    const left = await snapshot(DB);
    for (const table of ['customers', 'customer_addresses', 'jobs', 'job_assignments', 'job_status_events', 'job_notes', 'job_costs', 'invoices', 'invoice_items', 'payments', 'private_wages', 'ai_credit_periods', 'ai_allocations', 'ai_credit_ledger', 'requests', 'subscriptions'])
      expect(left[table]!.map(r => r.id), table).toEqual(before[table]!.map(r => r.id).filter(i => !String(i).startsWith('sample-')));
  } finally { await proxy?.dispose(); rmSync(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); }
});

it('upgrades a database that already has businesses and jobs without losing anything', () => {
  const dir = mkdtempSync(join(tmpdir(), 'tradegrid-upgrade-'));
  const d1 = (...args: string[]) => execFileSync(process.execPath, [WRANGLER, 'd1', ...args, '--local'], { cwd: dir, env: { ...process.env, CI: 'true' }, stdio: 'pipe' }).toString();
  const add = (file: string) => copyFileSync(join(source, file), join(dir, 'migrations', file));
  try {
    mkdirSync(join(dir, 'migrations'));
    writeFileSync(join(dir, 'wrangler.json'), JSON.stringify({ name: 'upgrade', compatibility_date: '2026-01-01', d1_databases: [{ binding: 'DB', database_name: 'upgrade', database_id: 'upgrade', migrations_dir: 'migrations' }] }));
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
