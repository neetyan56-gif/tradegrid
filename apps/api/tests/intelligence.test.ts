import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { z } from 'zod';
import { assess, coverageAt, matchService, openings, withoutContacts, type CallResult, type CreditHistory, type Dashboard, type InboxInfo, type IntelligenceInfo, type InvoiceAssist, type JobDetail, type ReceptionistInfo, type RequestRow, type VisionAnswer, type VisionInfo } from '@tradegrid/shared';
import { addMonths, CreditError, ensurePeriod, finalize, release, reserve, RUNS_PER_MINUTE } from '../src/credits';
import { checkedWords } from '../src/invoices';
import { ProviderError } from '../src/providerTypes';
import { ask, providersOf, schemas, useProvider } from '../src/providers';
import { createWorkspace, financialLeaks, register, send, setup } from './helpers';

let t: Awaited<ReturnType<typeof setup>>;
type Person = Awaited<ReturnType<typeof register>>;
let manager: Person, worker: Person, outsider: Person;
let people = 0;
beforeAll(async () => { t = await setup(); manager = await register(t.env, 'Max Manager'); worker = await register(t.env, 'Wes Worker'); outsider = await register(t.env, 'Olive Other'); });
afterAll(() => t?.close());

const ALL = ['receptionist', 'vision', 'inbox', 'invoice', 'receipt'];
async function shop(planId = 'essential', featureIds = ALL) {
  const owner = await register(t.env, `AI Owner ${++people}`);
  const id = await createWorkspace(t.env, owner.cookie, { planId, featureIds });
  await t.env.DB.batch([[manager.id, 'manager'], [worker.id, 'employee']].map(([user, role]) => t.env.DB.prepare('INSERT INTO memberships(id, workspace_id, user_id, role) VALUES (?, ?, ?, ?)').bind(`${id}-${role}`, id, user, role)));
  const call = (path: string, body?: unknown, method?: string, who = owner) => send(t.env, `/workspaces/${id}${path}`, { cookie: who.cookie, body, method });
  const get = async <T>(path: string, who = owner) => { const res = await call(path, undefined, 'GET', who); expect(res.status, path).toBe(200); return await res.json() as T; };
  const post = async <T>(path: string, body: unknown, method = 'POST') => { const res = await call(path, body, method); expect(res.status, await res.clone().text()).toBeLessThan(300); return await res.json() as T; };
  const phone = async (o: object = {}) => await post<CallResult>('/receptionist/calls', { callId: crypto.randomUUID(), scenarioId: 'night', time: '02:00', problem: 'A pipe burst under my kitchen sink.', ...o });
  const answered = async (o: object = {}) => { const r = await phone(o); if (!r.answered) throw new Error('not answered'); return r; };
  const credits = async () => (await get<Dashboard>('/dashboard')).credits;
  return { owner, id, call, get, post, phone, answered, credits };
}
const count = async (table: string, ws: string) => (await t.env.DB.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE workspace_id = ?`).bind(ws).first<{ n: number }>())!.n;
const jobFrom = (r: RequestRow) => ({ title: r.details.service ?? 'Visit', customerId: null, newCustomer: { name: r.details.name, companyName: '', email: r.details.email, phone: r.details.phone, notes: '', address: r.details.address }, addressId: null, newAddress: null, category: '', description: r.description, date: r.details.preferred?.date ?? null, time: r.details.preferred?.time ?? null, durationMinutes: 60, priority: 'urgent', status: r.details.preferred ? 'scheduled' : 'new_request', estimatedHours: null, actualHours: 0, assignees: [] });

describe('safety rules', () => {
  it.each([
    ['I can smell gas in the basement', 'gas'], ['There is a gas leak', 'gas'], ['It smells like rotten eggs', 'gas'], ['The CO alarm keeps going off', 'gas'],
    ['The outlet is sparking', 'electrical'], ['There is a burning smell by the panel', 'electrical'], ['Water is dripping onto the electrical panel', 'electrical'], ['I got a shock from the switch', 'electrical'],
    ['The ceiling is sagging and about to fall', 'structural'], ['A tree fell and the wall is leaning', 'structural'], ['There are flames behind the stove', 'fire'], ['My father is trapped', 'hurt'],
  ])('treats “%s” as an emergency', (text, hazard) => {
    const r = assess(text);
    expect(r.urgency).toBe('emergency');
    expect(r.hazard!.toLowerCase()).toContain(hazard);
    expect(r.advice).toMatch(/911/);
    expect(r.advice).not.toMatch(/\b(shut off|turn off|unscrew|replace|repair|fix|tighten|reset|flip|valve|breaker)\b/i); // no instructions, not even helpful ones
  });
  it('tells urgent from ordinary', () => {
    expect(['A pipe burst and water is everywhere', 'We have no heat', 'Water is coming through my roof'].map(x => assess(x).urgency)).toEqual(['urgent', 'urgent', 'urgent']);
    expect(['I would like a quote for a gas fireplace', 'Please install a new outlet', 'Can you paint the ceiling?', 'The tap drips'].map(x => assess(x))).toEqual(Array(4).fill({ urgency: 'normal', hazard: null, advice: null }));
  });
  it('matches a service by its words and removes contact details', () => {
    expect(matchService('my faucet drips', ['Drains', 'Faucets and fixtures'])).toBe('Faucets and fixtures');
    expect(matchService('please walk my dog', ['Drains'])).toBeNull();
    expect(withoutContacts('Mail me at pat@example.com or +1 (416) 555-0100, see https://x.example/a. It is 20 years old.')).toBe('Mail me at [email] or [number], see [link] It is 20 years old.');
  });
});

describe('coverage', () => {
  const day = { from: '08:00', to: '17:00' };
  const s = { hours: [day, day, day, day, day, null, null], coverage: 'sleep' as const, windows: [] as { name: string; days: number[]; from: string; to: string; answer: boolean }[] };
  const at = (coverage: 'working' | 'sleep' | 'continuous', d: number, time: string, windows = s.windows) => coverageAt({ ...s, coverage, windows }, d, time).answers;
  it('covers open hours, closed hours, or both', () => {
    expect([at('working', 0, '08:00'), at('working', 0, '17:00'), at('working', 5, '10:00')]).toEqual([true, false, false]);
    expect([at('sleep', 0, '07:59'), at('sleep', 0, '08:00'), at('sleep', 5, '10:00'), at('sleep', 0, '17:00')]).toEqual([true, false, true, true]);
    expect([at('continuous', 0, '12:00'), at('continuous', 6, '03:00')]).toEqual([true, true]);
  });
  it('lets a special time win, also past midnight', () => {
    const night = [{ name: 'Night off', days: [4], from: '22:00', to: '06:00', answer: false }];
    expect([at('sleep', 4, '23:00', night), at('sleep', 5, '05:59', night), at('sleep', 5, '06:00', night), at('sleep', 4, '05:00', night), at('sleep', 3, '23:00', night)]).toEqual([false, false, true, true, true]);
    expect(at('sleep', 2, '12:15', [{ name: 'Lunch', days: [2], from: '12:00', to: '13:00', answer: true }])).toBe(true);
  });
  it('offers only free times inside business hours and after the notice period', () => {
    const settings = { hours: s.hours, appointments: { offer: true, minutes: 60, noticeHours: 3 } };
    const monday = Date.parse('2027-01-04T07:00:00Z'); // 02:00 in Toronto
    const found = openings(settings, [{ start: Date.parse('2027-01-04T13:00:00Z'), end: Date.parse('2027-01-04T15:00:00Z') }], monday, 'America/Toronto');
    expect(found).toEqual([{ date: '2027-01-04', time: '10:00' }, { date: '2027-01-05', time: '08:00' }]);
    expect(openings(settings, [], Date.parse('2027-01-08T20:30:00Z'), 'America/Toronto')[0]).toEqual({ date: '2027-01-11', time: '08:00' }); // Friday 15:30, so Monday
    expect(openings({ ...settings, hours: Array(7).fill(null) }, [], monday, 'America/Toronto')).toEqual([]);
  });
});

describe('AI providers', () => {
  const answer = z.object({ ok: z.literal(true) }).strict();
  const quick = { wait: async () => {}, timeoutMs: 50 };
  const counted = (...results: (unknown | Error)[]) => { let n = 0; return { fn: async () => { const r = results[Math.min(n++, results.length - 1)]; if (r instanceof Error) throw r; return r; }, calls: () => n }; };
  it('tries again after a passing fault, up to three times', async () => {
    const once = counted(new ProviderError('busy'), { ok: true });
    expect(await ask(answer, once.fn, quick)).toEqual({ ok: true });
    expect(once.calls()).toBe(2);
    const never = counted(new Error('socket'));
    await expect(ask(answer, never.fn, quick)).rejects.toMatchObject({ code: 'unavailable' });
    expect(never.calls()).toBe(3);
  });
  it('stops waiting, and tells the provider to stop too', async () => {
    let stopped = 0;
    await expect(ask(answer, signal => new Promise((_, no) => signal.addEventListener('abort', () => { stopped++; no(new Error('aborted')); })), { ...quick, tries: 2 })).rejects.toMatchObject({ code: 'timeout' });
    expect(stopped).toBe(2);
  });
  it('never uses an answer that does not fit, and does not ask again', async () => {
    for (const bad of [{ ok: false }, { ok: true, extra: 1 }, 'ok', null]) {
      const c = counted(bad);
      await expect(ask(answer, c.fn, quick)).rejects.toMatchObject({ code: 'invalid_output' });
      expect(c.calls()).toBe(1);
    }
    const refused = counted(new ProviderError('refused'));
    await expect(ask(answer, refused.fn, quick)).rejects.toMatchObject({ code: 'refused' });
    expect(refused.calls()).toBe(1);
  });
  it('refuses verdicts and repair instructions in what AI writes', () => {
    const see = (text: string) => schemas.observe.safeParse({ observations: [{ text, x: 0.5, y: 0.5, unsure: false }], questions: [] }).success;
    expect(see('Water drips from the pipe')).toBe(true);
    for (const text of ['The panel is safe to use', 'This is a certified installation', 'Diagnosis: failed valve', 'It passed the inspection', 'Remove the cover and look inside', 'Relight the pilot']) expect(see(text), text).toBe(false);
    expect(schemas.understand.safeParse({ kind: 'request', service: null, urgency: 'normal', summary: 'x', reply: 'You can rewire it yourself' }).success).toBe(false);
  });
  it('accepts new wording for an invoice, but no new work, line or number', () => {
    const records = [{ id: 'a', text: 'Labour: Tap' }, { id: 'b', text: '15 mm pipe' }];
    const words = (lines: [string, string][], work = 'Replaced the tap') => () => checkedWords({ work, lines: lines.map(([recordId, description]) => ({ recordId, description })) }, records, 'Tap 2 bathrooms');
    expect(words([['b', 'Copper pipe, 15 mm'], ['a', 'Labour for the tap']], 'Work in 2 bathrooms')().descriptions).toEqual(['Labour for the tap', 'Copper pipe, 15 mm']);
    for (const bad of [words([['a', 'x']]), words([['a', 'x'], ['b', 'y'], ['c', 'Call-out fee']]), words([['a', 'x'], ['a', 'y']]), words([['a', 'x'], ['b', '20 mm pipe']]), words([['a', 'x'], ['b', 'y']], '3 hours of work')]) expect(bad).toThrow(ProviderError);
  });
  it('exists only as a simulation, only where sample data may be, and shows no keys', async () => {
    expect(Object.values(providersOf(t.env)).every(p => !p || p.simulated)).toBe(true);
    const live = { ...t.env, APP_ORIGIN: 'https://tradegrid.example', AI_LANGUAGE_KEY: 'sk-very-secret' };
    expect(Object.values(providersOf(live)).every(p => p === null)).toBe(true);
    const s = await shop();
    const info = await s.get<IntelligenceInfo>('/intelligence');
    expect(info.providers.map(p => [p.id, p.state])).toEqual([['language', 'simulated'], ['vision', 'simulated'], ['receipts', 'simulated'], ['speech', 'not_connected'], ['telephony', 'not_connected'], ['messages', 'simulated']]);
    expect(JSON.stringify(info)).not.toContain('sk-');
  });
  it('charges for a checked answer only, and gives everything back after a failure', async () => {
    const s = await shop();
    const c = { env: t.env, var: { member: { workspaceId: s.id } } } as unknown as Parameters<typeof useProvider>[0];
    const before = await s.credits();
    const use = (key: string, fn: () => Promise<unknown>, simulated = false) => useProvider(c, { simulated }, { featureId: 'receptionist', units: 2, key }, answer, fn, a => a, quick);
    await use('free', async () => ({ ok: true }), true);
    expect(await s.credits()).toEqual(before);
    await expect(use('bad', async () => ({ ok: 'maybe' }))).rejects.toMatchObject({ status: 502 });
    await expect(use('down', async () => { throw new Error('down'); })).rejects.toMatchObject({ status: 503 });
    expect(await s.credits()).toEqual(before);
    expect(await use('good', async () => ({ ok: true }))).toEqual({ ok: true });
    expect(await s.credits()).toMatchObject({ spent: 28, reserved: 0 });
    let asked = false;
    await expect(use('good', async () => { asked = true; return { ok: true }; })).rejects.toMatchObject({ status: 409 });
    expect(asked).toBe(false); // a repeat never reaches the provider
  });
});

describe('credit accounting', () => {
  const db = () => t.env.DB;
  const code = (p: Promise<unknown>) => p.then(() => 'ok', e => (e instanceof CreditError ? e.code : String(e)));
  const period = async (ws: string) => (await db().prepare('SELECT granted, reserved, spent FROM ai_credit_periods WHERE workspace_id = ? ORDER BY period_start DESC').bind(ws).first<{ granted: number; reserved: number; spent: number }>())!;
  it('holds, spends and gives back, with a ledger that adds up', async () => {
    const s = await shop();
    const run = await reserve(db(), s.id, { featureId: 'receptionist', units: 10, key: 'call-1' });
    expect([run.credits, await period(s.id)]).toEqual([140, { granted: 1480, reserved: 140, spent: 0 }]);
    expect(await finalize(db(), s.id, run, 4)).toBe(true);
    expect(await period(s.id)).toEqual({ granted: 1480, reserved: 0, spent: 56 });
    expect([await finalize(db(), s.id, run, 4), await release(db(), s.id, run.id, 'late')]).toEqual([false, false]);
    expect((await period(s.id)).spent).toBe(56);
    const more = await reserve(db(), s.id, { featureId: 'inbox', units: 3, key: 'x' });
    await finalize(db(), s.id, more, 99); // never more than was held
    expect((await period(s.id)).spent).toBe(59);
    const { entries } = await s.get<CreditHistory>('/intelligence/credits');
    expect(entries.map(e => [e.type, e.credits])).toEqual([['finalize', 3], ['reserve', 3], ['release', 84], ['finalize', 56], ['reserve', 140], ['grant', 1480]]);
    expect(entries[2]!.feature).toMatch(/receptionist/i);
  });
  it('counts the same action once, also when it arrives twice at the same moment', async () => {
    const s = await shop();
    const same = () => code(reserve(db(), s.id, { featureId: 'inbox', units: 1, key: 'same' }));
    expect((await Promise.all([same(), same(), same()])).sort()).toEqual(['duplicate', 'duplicate', 'ok']);
    expect((await period(s.id)).reserved).toBe(1);
    const other = await shop(); // another business may use the same key
    expect(await code(reserve(db(), other.id, { featureId: 'inbox', units: 1, key: 'same' }))).toBe('ok');
  });
  it('leaves what is set aside for other features alone', async () => {
    const s = await shop();
    const shares = new Map((await s.get<Dashboard>('/dashboard')).features.map(f => [f.id, f.allocated]));
    const pool = 1480 - [...shares.values()].reduce((a, b) => a + b, 0);
    const most = shares.get('inbox')! + pool;
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: most + 1, key: 'too much' }))).toBe('not_enough');
    expect(await count('ai_runs', s.id)).toBe(0);
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: most, key: 'all' }))).toBe('ok');
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: 1, key: 'one more' }))).toBe('not_enough');
    expect(await code(reserve(db(), s.id, { featureId: 'invoice', units: 1, key: 'own share' }))).toBe('ok');
  });
  it('never lets two requests spend the same last credits', async () => {
    const s = await shop('free', ['invoice']);
    const many = await Promise.all(Array.from({ length: 12 }, (_, i) => code(reserve(db(), s.id, { featureId: 'invoice', units: 2, key: `k${i}` })))); // 4 credits each, 30 in the plan
    expect(many.filter(x => x === 'ok')).toHaveLength(7);
    expect(await period(s.id)).toEqual({ granted: 30, reserved: 28, spent: 0 });
  });
  it('asks the plan and the switch before taking anything', async () => {
    const s = await shop('starter', ['invoice']);
    expect(await code(reserve(db(), s.id, { featureId: 'receptionist', units: 1, key: 'a' }))).toBe('not_entitled');
    expect(await code(reserve(db(), s.id, { featureId: 'vision', units: 1, key: 'b' }))).toBe('not_entitled');
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: 1, key: 'c' }))).toBe('switched_off');
    await expect(reserve(db(), s.id, { featureId: 'invoice', units: 0, key: 'd' })).rejects.toThrow(RangeError);
  });
  it('limits how fast one business can spend, and frees what was forgotten', async () => {
    const s = await shop();
    const start = new Date();
    for (let i = 0; i < RUNS_PER_MINUTE; i++) await reserve(db(), s.id, { featureId: 'inbox', units: 1, key: `r${i}` }, start);
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: 1, key: 'fast' }, start))).toBe('too_fast');
    expect(await code(reserve(db(), s.id, { featureId: 'inbox', units: 1, key: 'later' }, new Date(start.getTime() + 61_000)))).toBe('ok');
    for (let i = 0; i < 4; i++) await reserve(db(), s.id, { featureId: 'inbox', units: 1, key: `after${i}` }, new Date(start.getTime() + 2 * 3_600_000));
    expect((await period(s.id)).reserved).toBe(4); // the crashed ones were given back, ten at a time
  }, 60_000);
});

describe('monthly renewal', () => {
  const db = () => t.env.DB;
  it('keeps the day of the month, also through short months', () => {
    expect([1, 2, 3].map(n => addMonths('2027-01-31T10:00:00.000Z', n).slice(0, 10))).toEqual(['2027-02-28', '2027-03-31', '2027-04-30']);
    expect(addMonths('2027-12-15T00:00:00.000Z', 2)).toBe('2028-02-15T00:00:00.000Z');
  });
  const periods = async (ws: string) => (await db().prepare('SELECT period_start, period_end, granted, spent FROM ai_credit_periods WHERE workspace_id = ? ORDER BY period_start').bind(ws).all<{ period_start: string; period_end: string; granted: number; spent: number }>()).results;
  it('starts one new month, without a gap, when ten visits come at once', async () => {
    const s = await shop();
    const [first] = await periods(s.id);
    const end = new Date(first!.period_end);
    await ensurePeriod(db(), s.id, new Date(end.getTime() - 1));
    expect(await periods(s.id)).toHaveLength(1);
    const got = await Promise.all(Array.from({ length: 10 }, () => ensurePeriod(db(), s.id, end))); // the first moment of the new month
    expect(new Set(got.map(p => p!.id)).size).toBe(1);
    const all = await periods(s.id);
    expect(all).toHaveLength(2);
    expect(all[1]).toMatchObject({ period_start: first!.period_end, period_end: addMonths(first!.period_end, 1), granted: 1480, spent: 0 });
    expect((await db().prepare("SELECT COUNT(*) AS n FROM ai_credit_ledger WHERE workspace_id = ? AND event_type = 'grant'").bind(s.id).first<{ n: number }>())!.n).toBe(2);
    const shares = await db().prepare('SELECT SUM(allocated) AS n, COUNT(*) AS c FROM ai_allocations WHERE period_id = ?').bind(got[0]!.id).first<{ n: number; c: number }>();
    expect(shares).toEqual(await db().prepare("SELECT SUM(credits) AS n, COUNT(*) AS c FROM plan_trade_allocations WHERE plan_id = 'essential' AND trade_id = 'plumbing'").first());
  });
  it('does not carry credits over or pay for months that nobody used', async () => {
    const s = await shop();
    const [first] = await periods(s.id);
    const run = await reserve(db(), s.id, { featureId: 'inbox', units: 5, key: 'k' });
    await finalize(db(), s.id, run, 5);
    const later = new Date(Date.parse(addMonths(first!.period_end, 3)) + 1000);
    await ensurePeriod(db(), s.id, later);
    const all = await periods(s.id);
    expect(all.map(p => [p.period_start, p.granted, p.spent])).toEqual([[first!.period_start, 1480, 5], [addMonths(first!.period_end, 3), 1480, 0]]);
  });
  it('renews on the dashboard, and only for an active plan with a fixed amount', async () => {
    const past = (ws: string) => db().prepare("UPDATE ai_credit_periods SET period_start = '2026-01-01T00:00:00.000Z', period_end = '2026-02-01T00:00:00.000Z' WHERE workspace_id = ?").bind(ws).run();
    const s = await shop();
    await past(s.id);
    expect((await s.credits())!.granted).toBe(1480);
    await past((await shop('enterprise')).id).catch(() => {});
    const stopped = await shop();
    await past(stopped.id);
    await db().prepare("UPDATE subscriptions SET status = 'canceled' WHERE workspace_id = ?").bind(stopped.id).run();
    expect(await stopped.credits()).toBeNull();
    const big = await shop('enterprise');
    expect(await big.credits()).toBeNull();
    expect(await periods(big.id)).toHaveLength(0);
  });
});

describe('simulated receptionist', () => {
  it('takes a call at 2 a.m., writes the request, and books and charges nothing', async () => {
    const s = await shop();
    const before = await s.credits();
    const { call, request } = await s.answered();
    expect(call).toMatchObject({ mode: { mode: 'sleep', answers: true }, sample: 1, time: '02:00' });
    expect([...new Set(call.turns.map(x => x.step))]).toEqual(['greeting', 'problem', 'safety', 'contact', 'place', 'schedule', 'request', 'queue']);
    expect(call.turns.map(x => x.at)).toEqual([...call.turns.map(x => x.at)].sort((a, b) => a - b));
    expect(call.turns.find(x => x.who === 'receptionist')!.text).toMatch(/automated assistant/);
    expect(request).toMatchObject({ status: 'needs_review', source: 'phone', sample: 1, job_id: null, details: { name: 'Jordan Pell', phone: '416-555-0141', service: 'Burst pipes and leaks', urgency: 'urgent', hazard: null, inArea: true } });
    expect(request.details.preferred).not.toBeNull();
    expect(call.summary).toContain('Jordan Pell called');
    expect([await count('jobs', s.id), await count('ai_runs', s.id)]).toEqual([0, 0]);
    expect(await s.credits()).toEqual(before);
    expect((await s.get<{ body: string }[]>('/notifications')).some(n => n.body.startsWith('Simulated call: urgent request'))).toBe(true);
    expect((await s.get<IntelligenceInfo>('/intelligence'))).toMatchObject({ waiting: 1, history: [{ kind: 'receptionist', credits: 0, simulated: 1 }] });
  });
  it('sends dangerous callers to emergency services instead of booking them', async () => {
    const s = await shop();
    const { call, request } = await s.answered({ scenarioId: 'danger', time: '21:15', problem: 'I can smell gas near my furnace.' });
    expect(request.details).toMatchObject({ urgency: 'emergency', hazard: 'Possible gas or carbon monoxide', preferred: null });
    const said = call.turns.filter(x => x.who === 'receptionist').map(x => x.text);
    expect(said[1]).toMatch(/get everyone out now.*911/i); // the first thing after the greeting
    expect(said.join(' ')).toMatch(/will not book a visit while this is dangerous/);
    expect(said.join(' ')).not.toMatch(/\b(shut|turn) (it |the gas )?off\b|valve|breaker/i);
  });
  it('saves a call once, however often it is sent', async () => {
    const s = await shop();
    const callId = crypto.randomUUID();
    const [a, b] = await Promise.all([s.answered({ callId }), s.answered({ callId })]);
    expect(b.call.id).toBe(a.call.id);
    expect((await s.answered({ callId })).request.id).toBe(a.request.id);
    expect([await count('requests', s.id), await count('call_sessions', s.id)]).toEqual([1, 1]);
  });
  it('follows the settings: coverage, special times, services, areas and appointments', async () => {
    const s = await shop();
    const { settings } = await s.get<ReceptionistInfo>('/receptionist');
    const save = (o: object) => s.post('/receptionist', { ...settings, ...o }, 'PUT');
    await save({ coverage: 'working' });
    expect(await s.phone()).toEqual({ answered: false, reason: { answers: false, mode: 'sleep', window: null } });
    expect(await count('requests', s.id)).toBe(0);
    await save({ coverage: 'working', windows: [{ name: 'Night line', days: [0, 1, 2, 3, 4, 5, 6], from: '22:00', to: '06:00', answer: true }], services: ['Drains'], areas: ['Ottawa'], appointments: { offer: false, minutes: 60, noticeHours: 0 }, summary: 'short', greeting: 'Hello.' });
    const { call, request } = await s.answered();
    expect(call.mode).toEqual({ answers: true, mode: 'window', window: 'Night line' });
    expect(request.details).toMatchObject({ service: null, offered: false, preferred: null, address: { city: 'Ottawa' } });
    expect(call.turns.find(x => x.who === 'receptionist')!.text).toBe('Hello. You are speaking with an automated assistant.'); // callers are told even when the greeting leaves it out
    expect(call.summary.split('. ')).toHaveLength(1);
    for (const [bad, field] of [[{ hours: settings.hours.map(() => ({ from: '17:00', to: '08:00' })) }, 'hours.0'], [{ greeting: ' ' }, 'greeting'], [{ windows: [{ name: '', days: [0], from: '12:00', to: '13:00', answer: true }] }, 'windows.0.name'], [{ urgent: { alert: true, phone: 'call me' } }, 'urgent.phone']] as const) {
      const res = await s.call('/receptionist', { ...settings, ...bad }, 'PUT');
      expect([res.status, (await res.json() as { field: string }).field]).toEqual([400, field]);
    }
  });
  it('does not offer a time that is taken', async () => {
    const s = await shop();
    const first = (await s.answered()).request;
    await s.post(`/requests/${first.id}/convert`, jobFrom(first));
    const second = (await s.answered()).request;
    expect(second.details.preferred).not.toEqual(first.details.preferred);
  });
  it('needs the plan, the switch and the owner', async () => {
    const starter = await shop('starter', ['invoice']);
    const body = { callId: crypto.randomUUID(), scenarioId: 'night', time: '02:00', problem: 'A pipe burst.' };
    for (const path of ['/receptionist/calls', '/vision/observe']) expect((await starter.call(path, { ...body, sceneId: 'sink', key: crypto.randomUUID() })).status).toBe(422);
    const settings = (await starter.get<ReceptionistInfo>('/receptionist')).settings;
    expect((await starter.call('/receptionist', settings, 'PUT')).status).toBe(422);
    const off = await shop('essential', ['invoice']);
    expect((await off.call('/receptionist/calls', body)).status).toBe(422);
    expect((await off.call('/receptionist', settings, 'PUT')).status).toBe(200); // preparing it is fine
    expect((await off.call('/inbox/sync', {})).status).toBe(422);
    expect((await off.call('/receptionist/calls', body, 'POST', manager)).status).toBe(403);
  });
});

describe('request review', () => {
  it('becomes one job, with the customer, even when pressed twice', async () => {
    const s = await shop();
    const { request } = await s.answered();
    const results = await Promise.all([1, 2, 3].map(() => s.call(`/requests/${request.id}/convert`, jobFrom(request))));
    expect(results.map(r => r.status).sort()).toEqual([201, 409, 409]);
    expect([await count('jobs', s.id), await count('customers', s.id)]).toEqual([1, 1]);
    const { id } = await results.find(r => r.status === 201)!.json() as { id: string };
    const { job } = await s.get<JobDetail>(`/jobs/${id}`);
    expect(job).toMatchObject({ customer_name: 'Jordan Pell', status: 'scheduled', priority: 'urgent', sample: 1 });
    expect(await s.get<RequestRow>(`/requests/${request.id}`)).toMatchObject({ status: 'converted', job_id: id, match: { name: 'Jordan Pell' } });
    expect((await s.call(`/requests/${request.id}/status`, { status: 'rejected' })).status).toBe(409);
  });
  it('can be dismissed and brought back', async () => {
    const s = await shop();
    const { request } = await s.answered();
    await s.post(`/requests/${request.id}/status`, { status: 'rejected' });
    expect((await s.call(`/requests/${request.id}/convert`, jobFrom(request))).status).toBe(409);
    expect(await count('jobs', s.id)).toBe(0);
    await s.post(`/requests/${request.id}/status`, { status: 'needs_review' });
    expect((await s.call(`/requests/${request.id}/convert`, { ...jobFrom(request), title: '' })).status).toBe(400);
    expect((await s.call(`/requests/${request.id}/convert`, jobFrom(request))).status).toBe(201);
  });
  it('stays inside the business and with the right roles', async () => {
    const s = await shop();
    const { request } = await s.answered();
    await s.post('/inbox/sync', {});
    const message = (await s.get<InboxInfo>('/inbox')).messages[0]!;
    const reads = ['/requests', `/requests/${request.id}`, '/receptionist', '/inbox', '/vision', '/intelligence', '/intelligence/credits'];
    const writes: [string, string, unknown][] = [['/receptionist', 'PUT', {}], ['/receptionist/calls', 'POST', {}], [`/requests/${request.id}/convert`, 'POST', jobFrom(request)], [`/requests/${request.id}/status`, 'POST', { status: 'rejected' }], ['/inbox/sync', 'POST', {}], [`/inbox/${message.id}/status`, 'POST', { status: 'spam' }], [`/inbox/${message.id}/reply`, 'PUT', { reply: 'x' }], [`/inbox/${message.id}/request`, 'POST', {}], ['/vision/observe', 'POST', {}], ['/vision/sessions', 'POST', {}]];
    for (const path of reads) {
      expect((await send(t.env, `/workspaces/${s.id}${path}`)).status, path).toBe(401);
      expect((await s.call(path, undefined, 'GET', outsider)).status, path).toBe(404);
      expect((await s.call(path, undefined, 'GET', worker)).status, path).toBe(403);
      expect(financialLeaks(await s.get(path, manager), []), path).toEqual([]);
    }
    for (const [path, method, body] of writes) {
      expect((await s.call(path, body, method, outsider)).status, path).toBe(404);
      for (const who of [worker, manager]) expect((await s.call(path, body, method, who)).status, path).toBe(403);
    }
    // Another owner with the same features, using these ids inside their own business.
    const other = await shop();
    for (const [path, method, body] of writes.filter(([p]) => p.includes('sample-'))) expect((await other.call(path, body, method)).status, path).toBe(404);
    expect(await s.get<RequestRow>(`/requests/${request.id}`)).toMatchObject({ status: 'needs_review' });
  });
});

describe('inbox', () => {
  it('sorts each message once, and lets danger win over the sorting', async () => {
    const s = await shop();
    const before = await s.credits();
    expect(await s.post('/inbox/sync', {})).toEqual({ added: 6 });
    expect(await s.post('/inbox/sync', {})).toEqual({ added: 0 });
    const { messages } = await s.get<InboxInfo>('/inbox');
    const by = (name: string) => messages.find(m => m.sender === name)!;
    expect(messages.every(m => m.sample === 1)).toBe(true);
    expect(by('Dana Placeholder')).toMatchObject({ kind: 'request', status: 'new', request: { source: 'email', details: { phone: '416-555-0151', email: 'dana@example.com', address: { line: '9 Storybook Lane', city: 'Sampleton' }, urgency: 'urgent' } } });
    expect(by('Robin Notreal')).toMatchObject({ kind: 'request', safety: { urgency: 'emergency', hazard: 'Possible electrical danger' } });
    expect(by('Robin Notreal').reply).toMatch(/911/);
    expect(by('Rank Rocket Example')).toMatchObject({ kind: 'spam', status: 'spam', request: null, reply: '' });
    expect([by('Casey Invented').kind, by('Alex Fable').kind]).toEqual(['question', 'no_action']);
    expect(await count('requests', s.id)).toBe(3);
    expect(await s.credits()).toEqual(before);
  });
  it('turns a message into a job, and then refuses to throw it away', async () => {
    const s = await shop();
    await s.post('/inbox/sync', {});
    const { messages } = await s.get<InboxInfo>('/inbox');
    const m = messages.find(x => x.sender === 'Dana Placeholder')!;
    await s.post(`/requests/${m.request!.id}/convert`, jobFrom(m.request!));
    const now = (await s.get<InboxInfo>('/inbox')).messages.find(x => x.id === m.id)!;
    expect(now).toMatchObject({ status: 'converted', request: { status: 'converted' } });
    expect((await s.call(`/inbox/${m.id}/status`, { status: 'spam' })).status).toBe(409);
  });
  it('loses nothing when the AI fails, and the safety rules still work', async () => {
    const s = await shop();
    const language = providersOf(t.env).language!;
    const works = language.understand;
    language.understand = async () => ({ kind: 'spam', summary: 'The panel is safe to use' });
    try {
      language.understand = async () => { throw new ProviderError('busy'); };
      expect((await s.answered()).request.status).toBe('needs_review');
      language.understand = async () => ({ kind: 'spam', summary: 'The panel is safe to use' });
      expect(await s.post('/inbox/sync', {})).toEqual({ added: 6 });
      const { messages } = await s.get<InboxInfo>('/inbox');
      expect(messages.every(m => m.request?.status === 'needs_review')).toBe(true); // a person reads them all
      expect(messages.find(m => m.sender === 'Robin Notreal')).toMatchObject({ safety: { urgency: 'emergency' } });
      expect((await s.answered({ scenarioId: 'danger', time: '21:15', problem: 'I can smell gas.' })).request.details.urgency).toBe('emergency');
    } finally { language.understand = works; }
  });
  it('can correct the sorting, and approves replies without sending them', async () => {
    const s = await shop();
    await s.post('/inbox/sync', {});
    const find = async (name: string) => (await s.get<InboxInfo>('/inbox')).messages.find(x => x.sender === name)!;
    const spam = await find('Rank Rocket Example');
    await s.post(`/inbox/${spam.id}/status`, { status: 'new' });
    const question = await find('Casey Invented');
    await s.post(`/inbox/${question.id}/request`, {});
    expect((await s.call(`/inbox/${question.id}/request`, {})).status).toBe(409);
    expect(await find('Casey Invented')).toMatchObject({ kind: 'request', request: { status: 'needs_review' } });
    const lee = await find('Lee Makeup');
    await s.post(`/inbox/${lee.id}/status`, { status: 'dismissed' });
    expect(await find('Lee Makeup')).toMatchObject({ status: 'dismissed', request: { status: 'rejected' } });
    await s.post(`/inbox/${question.id}/reply`, { reply: 'Here is what we found.' }, 'PUT');
    expect(await find('Casey Invented')).toMatchObject({ reply: 'Here is what we found.', reply_approved_at: expect.any(String) });
    expect((await s.call(`/inbox/${question.id}/reply`, { reply: ' ' }, 'PUT')).status).toBe(400);
    expect(Object.keys(providersOf(t.env).messages!).sort()).toEqual(['list', 'simulated']); // there is nothing that could send
  });
});

describe('Live Vision', () => {
  const session = (o: object = {}) => ({ sessionId: crypto.randomUUID(), sceneId: 'sink', customer: 'Jordan Pell', phone: '416-555-0141', problem: 'Water drips under my sink.', observations: [{ text: 'Water drips from the pipe', by: 'simulated' }], notes: '', outcome: 'visit', seconds: 90, consent: true, checked: true, ...o });
  it('describes a drawn scene, and saves only what the contractor checked', async () => {
    const s = await shop();
    const { scenes } = await s.get<VisionInfo>('/vision');
    for (const scene of scenes) expect((await s.post<VisionAnswer>('/vision/observe', { sceneId: scene.id, problem: scene.problem, key: crypto.randomUUID() })).observations.length).toBeGreaterThan(0);
    expect((await s.call('/vision/observe', { sceneId: 'mine', problem: 'Something', key: crypto.randomUUID() })).status).toBe(404);
    const body = session();
    await s.post('/vision/sessions', body);
    await s.post('/vision/sessions', body); // sent twice
    const info = await s.get<VisionInfo>('/vision');
    expect(info.sessions).toHaveLength(1);
    expect(info.sessions[0]!.summary).toMatch(/not a safety inspection or a diagnosis/);
    expect(await s.get<RequestRow[]>('/requests')).toMatchObject([{ source: 'vision', status: 'needs_review', details: { name: 'Jordan Pell' } }]);
  });
  it('keeps contact details away from the provider', async () => {
    const s = await shop();
    const model = providersOf(t.env).vision!;
    const works = model.observe;
    const heard: string[] = [];
    model.observe = async (input, signal) => { heard.push(input.problem); return works(input, signal); };
    try { await s.post('/vision/observe', { sceneId: 'sink', problem: 'It leaks. Call 416-555-0141 or jordan@example.com', key: crypto.randomUUID() }); } finally { model.observe = works; }
    expect(heard).toEqual(['It leaks. Call [number] or [email]']);
  });
  it('insists on consent, a check, and emergency services when there is danger', async () => {
    const s = await shop();
    for (const [o, field] of [[{ consent: false }, 'consent'], [{ checked: false }, 'checked']] as const) expect(await (await s.call('/vision/sessions', session(o))).json()).toMatchObject({ field });
    const danger = { problem: 'There is a burning smell at my panel.' };
    const res = await s.call('/vision/sessions', session(danger));
    expect([res.status, (await res.json() as { field: string }).field]).toEqual([422, 'outcome']);
    expect(await count('vision_sessions', s.id)).toBe(0);
    const saved = await s.post<{ request: RequestRow }>('/vision/sessions', session({ ...danger, outcome: 'emergency' }));
    expect(saved.request.details).toMatchObject({ urgency: 'emergency', hazard: 'Possible electrical danger' });
  });
});

describe('AI Invoice Builder', () => {
  it('names the record behind every line, lists what is missing, and saves nothing', async () => {
    const s = await shop();
    const { id } = await s.post<{ id: string }>('/jobs', { ...jobFrom((await s.answered()).request), title: 'Replace tap', description: 'Two taps', date: null, time: null, status: 'completed', actualHours: 2 });
    await s.post(`/jobs/${id}/materials`, { name: 'Kitchen tap', quantity: 2, unitCents: 8000, sellCents: 12_000 });
    const before = await s.credits();
    const r = await s.post<InvoiceAssist>(`/jobs/${id}/invoice-assist`, { key: crypto.randomUUID() });
    expect(r.draft.items.map(i => [i.kind, i.quantity])).toEqual([['labour', 2], ['material', 2]]);
    expect(r.assist.sources).toEqual(['Hours recorded on the job', 'Material recorded on the job']);
    expect(r.assist.missing).toContain('You have not set what customers pay per hour.');
    expect([await count('invoices', s.id), await count('ai_runs', s.id)]).toEqual([0, 0]);
    expect(await s.credits()).toEqual(before);
    for (const who of [manager, worker]) expect((await s.call(`/jobs/${id}/invoice-assist`, { key: crypto.randomUUID() }, 'POST', who)).status).toBe(403);
  });
  it('does not invent work for an empty job', async () => {
    const s = await shop();
    const { id } = await s.post<{ id: string }>('/jobs', { ...jobFrom((await s.answered()).request), date: null, time: null, status: 'new_request' });
    const r = await s.post<InvoiceAssist>(`/jobs/${id}/invoice-assist`, { key: crypto.randomUUID() });
    expect(r.draft.items).toEqual([]);
    expect(r.assist.missing).toHaveLength(3);
  });
});

it('removing sample data takes every simulated result with it, and keeps real work', async () => {
  const s = await shop();
  const real = await s.post<{ id: string }>('/jobs', { ...jobFrom((await s.answered()).request), date: null, time: null, status: 'new_request', title: 'Real job' });
  await s.post('/inbox/sync', {});
  const { request } = await s.answered();
  await s.post(`/requests/${request.id}/convert`, jobFrom(request));
  expect(await s.get<{ jobs: number; results: number }>('/sample-data')).toMatchObject({ jobs: 1, results: 11 });
  await s.post('/sample-data', {}, 'DELETE');
  for (const table of ['requests', 'call_sessions', 'inbox_messages', 'vision_sessions']) expect(await count(table, s.id), table).toBe(0);
  expect(await count('jobs', s.id)).toBe(1);
  expect((await s.get<JobDetail>(`/jobs/${real.id}`)).job.title).toBe('Real job');
});
