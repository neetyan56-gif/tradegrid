import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { HTTPException } from 'hono/http-exception';
import { z } from 'zod';
import { assess, coverageAt, COVERAGES, moreUrgent, openings, toInstant, weekdayOf, withoutContacts, WEEKDAYS, type CallRecord, type CallResult, type CallStep, type CallTurn, type CoverageNow, type ReceptionistInfo, type ReceptionistSettings, type RequestDetails, type Understanding } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { audit, fail, isSample, readBody, requireManager, requireOwner } from './member';
import { providersOf, schemas, useProvider } from './providers';
import type { LanguageModel } from './providerTypes';
import { localToday } from './queries';
import { insertRequest, needFeature, requestRows, sampleId } from './requests';
import { callers, tradeServices, type Caller } from './simulated';

const clock = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, 'Choose a time');
const list = (what: string, max: number) => z.array(z.string().trim().min(1, `Enter ${what}`).max(80)).max(max);
const settingsSchema = z.object({
  hours: z.array(z.object({ from: clock, to: clock }).refine(h => h.from < h.to, 'Closing time must be after opening time').nullable()).length(7),
  coverage: z.enum(COVERAGES),
  windows: z.array(z.object({ name: z.string().trim().min(1, 'Name this time window').max(60), days: z.array(z.number().int().min(0).max(6)).min(1, 'Choose at least one day').max(7), from: clock, to: clock, answer: z.boolean() }).refine(w => w.from !== w.to, 'Start and end cannot be the same')).max(10),
  greeting: z.string().trim().min(1, 'Write a greeting').max(400), services: list('a service', 20), areas: list('a place', 20),
  appointments: z.object({ offer: z.boolean(), minutes: z.number().int().min(30, 'A visit lasts at least 30 minutes').max(480, 'A visit lasts at most 8 hours'), noticeHours: z.number().int().min(0).max(336, 'Notice is at most 14 days') }),
  urgent: z.object({ alert: z.boolean(), phone: z.string().trim().max(40).regex(/^[\d\s()+.x#-]*$/i, 'Enter a valid phone number') }),
  summary: z.enum(['short', 'full']),
});
type Business = { name: string; trade_id: string; service_area: string | null; timezone: string };
export async function receptionistOf(c: Context<Env>): Promise<{ business: Business; settings: ReceptionistSettings; saved: boolean }> {
  const db = drizzle(c.env.DB);
  const { workspaceId } = c.var.member;
  const [business, row] = await Promise.all([
    db.get<Business>(sql`SELECT w.name, w.trade_id, b.service_area, w.timezone FROM workspaces w LEFT JOIN business_profiles b ON b.workspace_id = w.id WHERE w.id = ${workspaceId}`),
    db.get<{ schedule_json: string; settings_json: string } | undefined>(sql`SELECT schedule_json, settings_json FROM receptionist_settings WHERE workspace_id = ${workspaceId}`),
  ]);
  const open = { from: '08:00', to: '17:00' };
  const defaults: ReceptionistSettings = {
    hours: [open, open, open, open, open, null, null], coverage: 'sleep', windows: [], greeting: `Thank you for calling ${business.name}. This is the automated assistant. I can take down what you need and pass it to the team. What can we help with?`.slice(0, 400),
    services: tradeServices(business.trade_id), areas: business.service_area ? [business.service_area.slice(0, 80)] : [], appointments: { offer: true, minutes: 60, noticeHours: 3 }, urgent: { alert: true, phone: '' }, summary: 'full',
  };
  return { business, saved: !!row, settings: row ? { ...defaults, ...JSON.parse(row.schedule_json), ...JSON.parse(row.settings_json) } as ReceptionistSettings : defaults };
}

/** When the AI does not answer, or answers badly, the customer's own words go to the owner unsorted. A request is never lost to a fault. */
export async function understand(c: Context<Env>, language: LanguageModel, meter: { featureId: string; key: string }, words: string, services: string[]): Promise<Understanding> {
  try {
    return await useProvider(c, language, { ...meter, units: 1 }, schemas.understand, signal => language.understand({ text: withoutContacts(words), services }, signal), a => a);
  } catch (error) {
    if (!(error instanceof HTTPException) || error.status < 500) throw error;
    return { kind: 'request', service: null, urgency: 'normal', summary: words.slice(0, 200), reply: '' };
  }
}

export function requestDetails(settings: Pick<ReceptionistSettings, 'services' | 'areas'>, text: string, found: Understanding, person: Pick<RequestDetails, 'name' | 'phone' | 'email' | 'address'>, preferred: RequestDetails['preferred'] = null): RequestDetails {
  const safety = assess(text);
  const service = found.service && settings.services.includes(found.service) ? found.service : null; // a service the business never listed was made up
  const city = person.address?.city.trim().toLowerCase();
  return { ...person, service, offered: settings.services.length ? !!service : null, inArea: settings.areas.length && city ? settings.areas.some(a => a.toLowerCase() === city) : null, urgency: moreUrgent(safety.urgency, found.urgency), hazard: safety.hazard, advice: safety.advice, preferred, summary: found.summary };
}

const spoken = (s: { date: string; time: string }) => { const [h, m] = s.time.split(':').map(Number) as [number, number]; return `${WEEKDAYS[weekdayOf(s.date)]} at ${h % 12 || 12}${m ? `:${String(m).padStart(2, '0')}` : ''} ${h < 12 ? 'a.m.' : 'p.m.'}`; };
/** The whole conversation, written from the business's own settings and calendar. Nothing here tells anyone how to repair something. */
function conversation(business: Business, s: ReceptionistSettings, mode: CoverageNow, caller: Caller, city: string, d: RequestDetails, slots: { date: string; time: string }[]) {
  const turns: CallTurn[] = [];
  let at = 0;
  const say = (who: CallTurn['who'], step: CallStep, text: string) => { turns.push({ who, step, text, at }); at += who === 'check' ? 2 : Math.ceil(text.split(/\s+/).length / 2.6) + 1; };
  const first = caller.name.split(' ')[0]!;
  const emergency = d.urgency === 'emergency';
  say('check', 'greeting', mode.mode === 'sleep' ? 'You are closed. Sleep mode answers right away.' : mode.mode === 'window' ? `Your “${mode.window}” window applies, so the receptionist answers.` : 'You are open, but nobody picked up. Working mode answers.');
  say('receptionist', 'greeting', /\b(automated|assistant|AI|robot)\b/i.test(s.greeting) ? s.greeting : `${s.greeting} You are speaking with an automated assistant.`);
  say('caller', 'problem', caller.problem);
  say('check', 'safety', emergency ? `${d.hazard ?? 'Possible danger'}. Safety comes before booking.` : d.urgency === 'urgent' ? 'No sign of immediate danger. Marked as urgent.' : 'No sign of danger.');
  if (emergency) {
    say('receptionist', 'safety', d.advice ?? 'If anyone is in danger, call 911 now.');
    say('caller', 'safety', 'Okay. We are leaving now.');
  }
  say('receptionist', 'contact', emergency ? 'Good. I am telling the team. What is your name and number?' : `${d.urgency === 'urgent' ? 'I am sorry, that sounds stressful.' : 'We can look into that.'} May I have your name and phone number?`);
  say('caller', 'contact', `${caller.name}, ${caller.phone}.`);
  say('receptionist', 'place', `Thank you, ${first}. What is the address?`);
  say('caller', 'place', `${caller.street}, ${city}.`);
  if (d.inArea !== null) say('check', 'place', d.inArea ? `${city} is in your service area.` : `${city} is not on your list of service areas. You decide.`);
  if (emergency) say('receptionist', 'schedule', 'I will not book a visit while this is dangerous. Please call 911 or your utility company now, if you have not yet. The team will call you when it is safe.');
  else if (!s.appointments.offer) say('receptionist', 'schedule', 'The team will contact you to find a time.');
  else {
    say('check', 'schedule', slots.length ? `Free in your calendar: ${slots.map(spoken).join(', or ')}` : 'No free time in the next two weeks.');
    say('receptionist', 'schedule', slots.length ? `I see ${slots.map(spoken).join(', or ')}${slots.length > 1 ? ' as free times. Which would you prefer?' : ' as a free time. Would that work?'} They still have to confirm it.` : 'I do not see a free time yet. The team will contact you to find one.');
    if (slots.length) say('caller', 'schedule', slots.length > 1 ? 'The first one, please.' : 'That works for me.');
  }
  say('check', 'request', d.service ? `Filed under ${d.service}.` : 'This is not on your list of services. You decide.');
  say('receptionist', 'queue', emergency ? 'I have passed everything on. Please stay out until emergency services say you can go back.' : `Thank you, ${first}. ${business.name} will confirm with you. If this becomes dangerous, call 911.`);
  say('check', 'queue', `The request is waiting for you.${d.urgency !== 'normal' && s.urgent.alert ? ` You get an alert here${s.urgent.phone ? `, and a real call would also ring ${s.urgent.phone}` : ''}.` : ''}`);
  return { turns, seconds: at };
}
function summarize(s: ReceptionistSettings, caller: Caller, city: string, d: RequestDetails) {
  const short = `${caller.name} called: ${d.summary}`;
  if (s.summary === 'short') return short;
  return [short, `${d.urgency === 'emergency' ? `Emergency. ${d.hazard ?? 'Possible danger'}. The caller was told to get to safety and call emergency services.` : d.urgency === 'urgent' ? 'Urgent.' : 'Not urgent.'}`, `Call back on ${caller.phone}. Address: ${caller.street}, ${city}.`, d.preferred ? `Prefers ${spoken(d.preferred)}, not confirmed.` : 'No time was agreed.'].join(' ');
}

type Saved = Omit<CallRecord, 'id' | 'created_at' | 'seconds' | 'summary' | 'request_id' | 'sample'>;
const callRows = async (c: Context<Env>, where = sql`1`) => (await drizzle(c.env.DB).all<Omit<CallRecord, keyof Saved> & { details_json: string }>(sql`SELECT id, created_at, duration_seconds AS seconds, summary, request_id, ${isSample('id')} AS sample, details_json FROM call_sessions
  WHERE workspace_id = ${c.var.member.workspaceId} AND details_json IS NOT NULL AND ${where} ORDER BY created_at DESC, rowid DESC LIMIT 20`)).map(({ details_json, ...r }): CallRecord => ({ ...r, ...JSON.parse(details_json) as Saved }));

const receptionist = new Hono<Env>();
receptionist.use('*', requireManager);
receptionist.get('/', async c => {
  const [{ business, settings, saved }, calls] = await Promise.all([receptionistOf(c), callRows(c)]);
  const simulation = !!providersOf(c.env).language;
  return c.json<ReceptionistInfo>({ settings, saved, simulation, calls, scenarios: simulation ? callers(business.trade_id).map(({ name: _n, phone: _p, street: _s, ...s }) => s) : [] });
});
receptionist.put('/', requireOwner, async c => {
  const { hours, coverage, windows, ...rest } = await readBody(c, settingsSchema);
  const { workspaceId } = c.var.member;
  await needFeature(c, 'receptionist', false); // it can be set up before it is switched on
  await batch(c.env.DB, [
    sql`INSERT INTO receptionist_settings(id, workspace_id, schedule_json, settings_json, fallback_contact, timezone) SELECT ${crypto.randomUUID()}, id, ${JSON.stringify({ hours, coverage, windows })}, ${JSON.stringify(rest)}, ${rest.urgent.phone || null}, timezone FROM workspaces WHERE id = ${workspaceId}
      ON CONFLICT(workspace_id) DO UPDATE SET schedule_json = excluded.schedule_json, settings_json = excluded.settings_json, fallback_contact = excluded.fallback_contact, timezone = excluded.timezone`,
    audit(c, 'receptionist.updated', 'workspace', workspaceId),
  ]);
  return c.json({ saved: true });
});

/** Plays a fictional call through the business's real settings and calendar. No phone rings. The same callId never makes a second request. */
receptionist.post('/calls', requireOwner, async c => {
  const input = await readBody(c, z.object({ callId: z.string().uuid(), scenarioId: z.string().max(40), time: clock, problem: z.string().trim().min(5, 'Write what the caller says').max(400) }));
  const { language } = providersOf(c.env);
  if (!language) fail(404, 'Not found');
  await needFeature(c, 'receptionist');
  const { business, settings } = await receptionistOf(c);
  const found = callers(business.trade_id).find(s => s.id === input.scenarioId) ?? fail(404, 'Call not found');
  const caller = { ...found, problem: input.problem };
  const { workspaceId } = c.var.member;
  const db = drizzle(c.env.DB);
  const id = sampleId(c, 'call', input.callId);
  const requestId = sampleId(c, 'request', input.callId);
  const answer = async () => {
    const [call] = await callRows(c, sql`id = ${id}`);
    const [request] = await requestRows(db, workspaceId, sql`r.id = ${requestId}`);
    return call && request ? c.json<CallResult>({ answered: true, call, request }) : null;
  };
  const again = await answer();
  if (again) return again;

  const today = localToday(business.timezone);
  const mode = coverageAt(settings, weekdayOf(today), input.time);
  if (!mode.answers) return c.json<CallResult>({ answered: false, reason: mode });
  const now = Math.max(Date.now(), Date.parse(toInstant(today, input.time, business.timezone)));
  // shortcut: one minute, a real call is charged by the phone company's own count once one is approved.
  const understood = await understand(c, language, { featureId: 'receptionist', key: `call:${input.callId}` }, caller.problem, settings.services);
  const city = settings.areas[0] ?? 'Sampleton';
  const details = requestDetails(settings, caller.problem, understood, { name: caller.name, phone: caller.phone, email: '', address: { line: caller.street, city, region: '', postalCode: '' } });
  const busy = await db.all<{ start: string; end: string }>(sql`SELECT scheduled_start AS start, COALESCE(scheduled_end, scheduled_start) AS end FROM jobs WHERE workspace_id = ${workspaceId} AND archived_at IS NULL AND status NOT IN ('completed', 'cancelled') AND scheduled_start IS NOT NULL
    AND scheduled_start < ${new Date(now + 15 * 86_400_000).toISOString()} AND COALESCE(scheduled_end, scheduled_start) > ${new Date(now).toISOString()} LIMIT 500`);
  const slots = details.urgency === 'emergency' || !settings.appointments.offer ? [] : openings(settings, busy.map(b => ({ start: Date.parse(b.start), end: Date.parse(b.end) })), now, business.timezone);
  details.preferred = slots[0] ?? null;
  const { turns, seconds } = conversation(business, settings, mode, caller, city, details, slots);
  const saved: Saved = { title: caller.title, time: input.time, mode, turns };
  try {
    await batch(c.env.DB, [
      insertRequest(c, requestId, { source: 'phone', key: input.callId, description: caller.problem, details }),
      sql`INSERT INTO call_sessions(id, workspace_id, provider_call_id, request_id, status, summary, duration_seconds, details_json, created_at) VALUES (${id}, ${workspaceId}, ${id}, ${requestId}, 'simulated', ${summarize(settings, caller, city, details)}, ${seconds}, ${JSON.stringify(saved)}, ${new Date().toISOString()})`,
      ...(details.urgency !== 'normal' && settings.urgent.alert ? [sql`INSERT INTO notifications(id, workspace_id, user_id, kind, body) VALUES (${crypto.randomUUID()}, ${workspaceId}, ${c.var.user.id}, 'simulated_call', ${`Simulated call: ${details.urgency === 'emergency' ? 'emergency' : 'urgent request'} from ${caller.name}. It is waiting under AI Receptionist.`})`] : []),
    ]);
  } catch (error) { if (!String(error).includes('UNIQUE')) throw error; } // the same call sent twice at once: show the one that was saved
  return (await answer())!;
});
export default receptionist;
