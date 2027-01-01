import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import app from '../src/index';
import { createWorkspace, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
let ws: string;
type Person = Awaited<ReturnType<typeof register>>;
let outsider: Person, owner: Person, manager: Person, worker: Person;
beforeAll(async () => {
  t = await setup();
  [owner, outsider, manager, worker] = [await register(t.env, 'Owner'), await register(t.env, 'Outsider'), await register(t.env, 'Manager'), await register(t.env, 'Worker')];
  ws = await createWorkspace(t.env, owner.cookie, { planId: 'essential' });
  await createWorkspace(t.env, outsider.cookie);
  for (const [who, role] of [[manager, 'manager'], [worker, 'employee']] as const) await t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(role, ws, who.id, role).run();
});
afterAll(() => t?.close());

const PREFIX = '/api/v1/workspaces/:workspaceId';
/** Read from the running app, so a route added later is tested too. */
const routes = [...new Set(app.routes.filter(r => r.method !== 'ALL' && r.path.startsWith(`${PREFIX}/`)).map(r => `${r.method} ${r.path.slice(PREFIX.length)}`))].sort();
const ask = async (route: string, cookie?: string, origin?: string) => {
  const [method = '', path = ''] = route.split(' ');
  return (await send(t.env, `/workspaces/${ws}${path.replace(/:\w+(\{[^}]*\})?/g, 'none')}`, { method, cookie, origin, body: method === 'GET' ? undefined : {} })).status;
};
const answers = async (cookie?: string, origin?: string, only = routes) => Object.fromEntries(await Promise.all(only.map(async r => [r, await ask(r, cookie, origin)] as const)));
const all = (status: number, only = routes) => Object.fromEntries(only.map(r => [r, status]));

const EMPLOYEE = [
  'DELETE /photos/:photoId',
  'GET /dashboard',
  'GET /jobs',
  'GET /jobs/:jobId',
  'GET /jobs/:jobId/reports',
  'GET /my-day',
  'GET /notifications',
  'GET /overview',
  'GET /photos',
  'GET /photos/:photoId/content',
  'GET /photos/filters',
  'GET /photos/jobs',
  'GET /photos/setup',
  'GET /search',
  'PATCH /photos/:photoId',
  'POST /jobs/:jobId/materials',
  'POST /jobs/:jobId/notes',
  'POST /jobs/:jobId/reports',
  'POST /jobs/:jobId/status',
  'POST /notifications/read',
  'PUT /jobs/:jobId/materials/:materialId',
  'PUT /photos/:photoId',
];
/** On top of what an employee may ask for. */
const MANAGER = [
  'DELETE /jobs/:jobId/materials/:materialId',
  'GET /customers',
  'GET /customers/:customerId',
  'GET /inbox',
  'GET /intelligence',
  'GET /intelligence/credits',
  'GET /marketplace/businesses',
  'GET /marketplace/businesses/:id',
  'GET /marketplace/listings',
  'GET /marketplace/listings/:id',
  'GET /marketplace/profile',
  'GET /marketplace/requests',
  'GET /marketplace/services',
  'GET /marketplace/services/:id',
  'GET /network',
  'GET /network/conversations',
  'GET /network/conversations/:id',
  'GET /network/opportunities',
  'GET /network/referrals',
  'GET /receptionist',
  'GET /requests',
  'GET /requests/:requestId',
  'GET /team',
  'GET /team/:memberId',
  'GET /team/directory',
  'GET /vision',
  'POST /customers',
  'POST /jobs',
  'POST /jobs/:jobId/archive',
  'POST /network/referrals',
  'PUT /customers/:customerId',
  'PUT /jobs/:jobId',
  'PUT /marketplace/businesses/:id/saved',
];

describe('every route of a business', () => {
  it('needs a login, and does not exist for anybody from another business', async () => {
    expect(routes.length).toBeGreaterThan(90);
    expect(await answers()).toEqual(all(401));
    expect(await answers(outsider.cookie)).toEqual(all(404));
  });
  it('refuses a change that another website asks for', async () => {
    const writes = routes.filter(r => !r.startsWith('GET'));
    expect(await answers(owner.cookie, 'https://evil.example', writes)).toEqual(all(403, writes));
  });
  it('is closed to employees and managers unless it is on this list', async () => {
    const open = async (who: Person) => Object.entries(await answers(who.cookie)).filter(([, status]) => status !== 403).map(([route]) => route);
    // Inside these, people still see only what is theirs: an employee their own jobs, neither of them any money.
    expect(await open(worker)).toEqual(EMPLOYEE);
    expect(await open(manager)).toEqual([...EMPLOYEE, ...MANAGER].sort());
  });
});
