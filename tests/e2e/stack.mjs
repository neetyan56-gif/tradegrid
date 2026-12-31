// Runs the deployed parts on this computer: gateway, private API Worker, database, and a stand-in for Auth0.
import { execFileSync, spawn } from 'node:child_process';
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { CLIENT, ISSUER, startProvider } from './provider.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..', '..');
const api = join(root, 'apps', 'api');
const web = join(root, 'apps', 'web');
const wrangler = join(dirname(createRequire(join(api, 'package.json')).resolve('wrangler/package.json')), 'bin', 'wrangler.js');
const state = mkdtempSync(join(tmpdir(), 'tradegrid-e2e-'));
const env = { ...process.env, CI: 'true', WRANGLER_SEND_METRICS: 'false', WRANGLER_REGISTRY_PATH: join(state, 'registry'), NO_PROXY: '*', no_proxy: '*' };

// Staging has no photo bucket yet, so this copy of its settings adds a simulated one. Tests for "no storage" switch it off again.
mkdirSync(join(api, '.wrangler'), { recursive: true });
const config = join(api, '.wrangler', 'e2e.jsonc');
writeFileSync(config, readFileSync(join(api, 'wrangler.jsonc'), 'utf8').replace('"main": "src/', '"main": "../src/').replaceAll('"../../packages', '"../../../packages')
  .replace('"staging": {', '"staging": { "r2_buckets": [{ "binding": "PHOTOS", "bucket_name": "e2e-photos" }],'));

execFileSync(process.execPath, [wrangler, 'd1', 'migrations', 'apply', 'DB', '--config', config, '--env', 'staging', '--local', '--persist-to', state], { cwd: api, env, stdio: 'pipe' });
// Quiet unless a server stops by itself: the browser probing the throwaway certificate fills the log with harmless errors.
let stopping = false;
const run = (cwd, args) => {
  const child = spawn(process.execPath, [wrangler, ...args], { cwd, env, stdio: ['ignore', 'pipe', 'pipe'] });
  let log = '';
  for (const stream of [child.stdout, child.stderr]) stream.on('data', text => { log = (log + text).slice(-8000); });
  child.on('exit', () => { if (!stopping) { console.error(log); process.exit(1); } });
  return child;
};
const children = [
  run(api, ['dev', '--config', config, '--env', 'staging', '--local', '--port', '8821', '--inspector-port', '9321', '--persist-to', state, '--var', `OIDC_ISSUER:${ISSUER}`, '--var', `OIDC_CLIENT_ID:${CLIENT.id}`, '--var', `OIDC_CLIENT_SECRET:${CLIENT.secret}`]),
  // "pages dev" ignores the services in the config file, so the private link is repeated here.
  run(web, ['pages', 'dev', '--cwd', 'deploy/staging', '--port', '8822', '--local-protocol', 'https', '--binding', 'SITE_PASSWORD=made-up-site-password-for-tests', '--service', 'API=tradegrid-api-staging']),
];
const stop = () => { stopping = true; for (const child of children) child.kill(); setTimeout(() => { rmSync(state, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 }); process.exit(); }, 1500); };
process.on('SIGTERM', stop);
process.on('SIGINT', stop);

const provider = startProvider();
const authorization = `Basic ${Buffer.from('tradegrid:made-up-site-password-for-tests').toString('base64')}`;
process.env.NODE_TLS_REJECT_UNAUTHORIZED = '0'; // only this helper, only for the throwaway local certificate
const timer = setInterval(async () => {
  const ok = await fetch('https://127.0.0.1:8822/api/v1/catalog', { headers: { authorization } }).then(r => r.ok, () => false);
  if (ok) { clearInterval(timer); provider.ready = true; }
}, 500);
