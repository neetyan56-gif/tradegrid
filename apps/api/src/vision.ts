import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { assess, withoutContacts, VISION_OUTCOMES, type VisionAnswer, type VisionInfo, type VisionSession } from '@tradegrid/shared';
import type { Env } from './env';
import { batch } from './batch';
import { fail, isSample, readBody, requireManager, requireOwner } from './member';
import { providersOf, schemas, useProvider } from './providers';
import { receptionistOf, requestDetails } from './receptionist';
import { insertRequest, needFeature, requestRows, sampleId } from './requests';
import { SCENES } from './simulated';

type Saved = Omit<VisionSession, 'id' | 'created_at' | 'summary' | 'seconds' | 'request_id' | 'sample'>;
const rows = async (c: Context<Env>, where = sql`1`) => (await drizzle(c.env.DB).all<Omit<VisionSession, keyof Saved> & { details_json: string }>(sql`SELECT id, created_at, summary, duration_seconds AS seconds, request_id, ${isSample('id')} AS sample, details_json FROM vision_sessions
  WHERE workspace_id = ${c.var.member.workspaceId} AND details_json IS NOT NULL AND ${where} ORDER BY created_at DESC, rowid DESC LIMIT 20`)).map(({ details_json, ...r }): VisionSession => ({ ...r, ...JSON.parse(details_json) as Saved }));
const problem = z.string().trim().min(5, 'Describe the problem').max(400);

const vision = new Hono<Env>();
vision.use('*', requireManager);
vision.get('/', async c => { const simulation = !!providersOf(c.env).vision; return c.json<VisionInfo>({ simulation, scenes: simulation ? SCENES : [], sessions: await rows(c) }); });

/** Prepared observations for a drawn scene. A picture from a real camera is never sent here, or anywhere. */
vision.post('/observe', requireOwner, async c => {
  const input = await readBody(c, z.object({ sceneId: z.string().max(40), problem, key: z.string().uuid() }));
  const { vision: model } = providersOf(c.env);
  if (!model || !SCENES.some(s => s.id === input.sceneId)) fail(404, 'Scene not found');
  await needFeature(c, 'vision');
  const answer = await useProvider(c, model, { featureId: 'vision', units: 1, key: `vision:${input.key}` }, schemas.observe, signal => model.observe({ picture: { sceneId: input.sceneId }, problem: withoutContacts(input.problem) }, signal), a => a);
  return c.json<VisionAnswer>({ ...answer, safety: assess(input.problem) });
});

const OUTCOME = { visit: 'Next step: book a visit.', callback: 'Next step: call the customer back.', emergency: 'Next step: emergency services. The customer was told to get to safety.' };
/** Saves what the contractor checked, and puts a request in the review queue. */
vision.post('/sessions', requireOwner, async c => {
  const input = await readBody(c, z.object({
    sessionId: z.string().uuid(), sceneId: z.string().max(40).nullable(), customer: z.string().trim().min(1, 'Enter the customer’s name').max(120), phone: z.string().trim().max(40).regex(/^[\d\s()+.x#-]*$/i, 'Enter a valid phone number'), problem,
    observations: z.array(z.object({ text: z.string().trim().min(1, 'Write the observation or remove it').max(200), by: z.enum(['simulated', 'contractor']) })).max(20), notes: z.string().trim().max(1000), outcome: z.enum(VISION_OUTCOMES), seconds: z.number().int().min(0).max(7200),
    consent: z.literal(true, { message: 'The customer has to agree first' }), checked: z.literal(true, { message: 'Confirm that you checked the observations' }),
  }));
  if (!providersOf(c.env).vision) fail(404, 'Not found');
  await needFeature(c, 'vision');
  const { workspaceId } = c.var.member;
  const id = sampleId(c, 'vision', input.sessionId);
  const requestId = sampleId(c, 'request', input.sessionId);
  const text = [input.problem, ...input.observations.map(o => o.text), input.notes].join('\n');
  const safety = assess(text);
  if (safety.urgency === 'emergency' && input.outcome !== 'emergency') fail(422, `${safety.hazard}. Choose emergency services as the next step.`, 'outcome');
  const scene = SCENES.find(s => s.id === input.sceneId);
  const { settings } = await receptionistOf(c);
  const summary = [`${input.customer} showed: ${input.problem}`, input.observations.length ? `Seen: ${input.observations.map(o => o.text).join('; ')}.` : 'Nothing was noted from the picture.', input.notes && `Notes: ${input.notes}`, OUTCOME[input.outcome], 'This is not a safety inspection or a diagnosis.'].filter(Boolean).join(' ');
  const details = requestDetails(settings, text, { kind: 'request', service: null, urgency: input.outcome === 'emergency' ? 'emergency' : 'normal', summary: input.problem, reply: '' }, { name: input.customer, phone: input.phone, email: '', address: null });
  const saved: Saved = { title: scene?.title ?? 'Your own camera', customer: input.customer, problem: input.problem, observations: input.observations, notes: input.notes, outcome: input.outcome, safety };
  try {
    const now = new Date().toISOString();
    await batch(c.env.DB, [
      insertRequest(c, requestId, { source: 'vision', key: input.sessionId, description: summary, details: { ...details, offered: null } }),
      sql`INSERT INTO vision_sessions(id, workspace_id, request_id, status, consent_at, summary, duration_seconds, details_json, created_at) VALUES (${id}, ${workspaceId}, ${requestId}, 'simulated', ${now}, ${summary}, ${input.seconds}, ${JSON.stringify(saved)}, ${now})`,
    ]);
  } catch (error) { if (!String(error).includes('UNIQUE')) throw error; } // sent twice: show the one that was saved
  const [[session], [request]] = await Promise.all([rows(c, sql`id = ${id}`), requestRows(drizzle(c.env.DB), workspaceId, sql`r.id = ${requestId}`)]);
  return c.json({ session, request }, 201);
});
export default vision;
