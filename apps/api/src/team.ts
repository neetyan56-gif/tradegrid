import { Hono, type Context } from 'hono';
import { drizzle } from 'drizzle-orm/d1';
import { sql } from 'drizzle-orm';
import { z } from 'zod';
import { availability, INVITE_DAYS, STAFF_ROLES, type Employee, type EmployeeProfile, type Invitation, type InvitePreview, type PayRate, type StaffRole, type TeamDirectory, type TeamMember, type Visit } from '@tradegrid/shared';
import type { Env } from './env';
import { randomToken, requireUser, sha256 } from './auth';
import { batch } from './batch';
import { customerSchema } from './customers';
import { audit, fail, isSample, readBody, requireManager, requireOwner } from './member';
import { centsSchema } from './money';
import { jobRows, OPEN, STATUS, teamRows } from './queries';

const person = z.object({ jobTitle: z.string().trim().max(80), phone: customerSchema.shape.phone });
const nameSchema = z.string().trim().min(1, 'Enter a name').max(80);
const roleSchema = z.enum(STAFF_ROLES, { errorMap: () => ({ message: 'Choose Employee or Manager' }) });

/** NULL, and so never enough, for a business without a subscription. Enterprise has no number until one is agreed. */
const limit = (ws: string) => sql`(SELECT COALESCE(s.seat_limit_override, p.seat_limit, 1000000000) FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.workspace_id = ${ws})`;
const used = (ws: string) => sql`(SELECT COUNT(*) FROM memberships WHERE workspace_id = ${ws} AND status = 'active')`;
const usable = (now: string) => sql`accepted_at IS NULL AND revoked_at IS NULL AND expires_at > ${now}`;
const held = (ws: string, now: string) => sql`(SELECT COUNT(*) FROM invitations WHERE workspace_id = ${ws} AND ${usable(now)})`;
/** True while one more person fits. Used inside the write itself, so two at the same moment cannot share the last seat. */
export const seatFree = (ws: string, now: string, adding = 1) => sql`${used(ws)} + ${held(ws, now)} + ${adding} <= ${limit(ws)}`;
const noSeats = () => fail(422, 'All the seats on your plan are taken. Deactivate someone or cancel an invitation first.');

const team = new Hono<Env>();
const timezoneOf = async (c: Context<Env>) => (await drizzle(c.env.DB).get<{ timezone: string }>(sql`SELECT timezone FROM workspaces WHERE id = ${c.var.member.workspaceId}`)).timezone;

team.get('/', requireManager, async c => c.json<TeamMember[]>(await teamRows(drizzle(c.env.DB), c.var.member.workspaceId, await timezoneOf(c))));

async function employees(c: Context<Env>, only?: string): Promise<Employee[]> {
  const db = drizzle(c.env.DB);
  const { workspaceId, role } = c.var.member;
  const [timezone, rows, visits] = await Promise.all([
    timezoneOf(c),
    db.all<Omit<Employee, 'availability' | 'active'> & { active: number }>(sql`SELECT m.id, u.display_name AS name, m.role, m.status = 'active' AS active, m.job_title, m.phone, ${isSample('m.id')} AS sample, ${role === 'owner' ? sql`u.email_normalized` : sql`NULL`} AS email
      FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ${workspaceId}${only ? sql` AND m.id = ${only}` : sql``} ORDER BY m.status = 'active' DESC, m.role = 'owner' DESC, u.display_name COLLATE NOCASE`),
    db.all<Visit & { member: string }>(sql`SELECT ja.membership_id AS member, j.id, j.title, ${STATUS} AS status, j.scheduled_start AS start, j.scheduled_end AS end FROM job_assignments ja JOIN jobs j ON j.workspace_id = ja.workspace_id AND j.id = ja.job_id
      WHERE ja.workspace_id = ${workspaceId}${only ? sql` AND ja.membership_id = ${only}` : sql``} AND j.archived_at IS NULL AND ${OPEN}`),
  ]);
  return rows.map(r => ({ ...r, active: !!r.active, availability: availability(visits.filter(v => v.member === r.id).map(({ member: _, ...v }) => v), Date.now(), timezone) }));
}

team.get('/directory', requireManager, async c => {
  const db = drizzle(c.env.DB);
  const { workspaceId, role } = c.var.member;
  const now = new Date().toISOString();
  const [members, seats, invitations] = await Promise.all([
    employees(c),
    db.get<TeamDirectory['seats']>(sql`SELECT ${used(workspaceId)} AS used, ${held(workspaceId, now)} AS held, (SELECT COALESCE(s.seat_limit_override, p.seat_limit) FROM subscriptions s JOIN plans p ON p.id = s.plan_id WHERE s.workspace_id = ${workspaceId}) AS "limit"`),
    role === 'owner' ? db.all<Omit<Invitation, 'expired'>>(sql`SELECT id, COALESCE(display_name, email_normalized) AS name, email_normalized AS email, role, job_title, phone, expires_at FROM invitations
      WHERE workspace_id = ${workspaceId} AND accepted_at IS NULL AND revoked_at IS NULL ORDER BY rowid DESC LIMIT 50`) : null,
  ]);
  return c.json<TeamDirectory>({ seats, members, invitations: invitations && invitations.map(i => ({ ...i, expired: i.expires_at <= now })) });
});

/** The link is shown this once: only its hash is saved. Inviting the same address again replaces the earlier link. */
team.post('/invitations', requireOwner, async c => {
  const input = await readBody(c, person.extend({ name: nameSchema, email: z.string().trim().toLowerCase().email('Enter a valid email address').max(254), role: roleSchema }));
  const { workspaceId } = c.var.member;
  if (await drizzle(c.env.DB).get(sql`SELECT 1 FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.workspace_id = ${workspaceId} AND m.status = 'active' AND u.email_normalized = ${input.email}`)) fail(409, 'This person is already on your team', 'email');
  const [id, token, now] = [crypto.randomUUID(), randomToken(), new Date()];
  const expiresAt = new Date(now.getTime() + INVITE_DAYS * 86_400_000).toISOString();
  // Without a free seat the role becomes NULL, which the column refuses, and the whole batch is undone.
  await batch(c.env.DB, [
    sql`UPDATE invitations SET revoked_at = ${now.toISOString()} WHERE workspace_id = ${workspaceId} AND email_normalized = ${input.email} AND accepted_at IS NULL AND revoked_at IS NULL`,
    sql`INSERT INTO invitations(id, workspace_id, email_normalized, token_hash, role, expires_at, display_name, job_title, phone)
      VALUES (${id}, ${workspaceId}, ${input.email}, ${await sha256(token)}, CASE WHEN ${seatFree(workspaceId, now.toISOString())} THEN ${input.role} END, ${expiresAt}, ${input.name}, ${input.jobTitle || null}, ${input.phone || null})`,
    audit(c, 'invitation.created', 'workspace', id),
  ]).catch(error => { if (String(error).includes('invitations.role')) noSeats(); throw error; });
  // After the # so the browser never sends it to a server or in a Referer header.
  return c.json({ id, link: `${c.env.APP_ORIGIN}/invite#${token}`, expiresAt }, 201);
});
team.delete('/invitations/:invitationId', requireOwner, async c => {
  const { workspaceId } = c.var.member;
  const found = await drizzle(c.env.DB).get<{ id: string } | undefined>(sql`SELECT id FROM invitations WHERE workspace_id = ${workspaceId} AND id = ${c.req.param('invitationId')} AND accepted_at IS NULL AND revoked_at IS NULL`) ?? fail(404, 'This invitation was already used or cancelled');
  await batch(c.env.DB, [
    sql`UPDATE invitations SET revoked_at = ${new Date().toISOString()} WHERE workspace_id = ${workspaceId} AND id = ${found.id} AND accepted_at IS NULL`,
    audit(c, 'invitation.revoked', 'workspace', found.id),
  ]);
  return c.json({ id: found.id });
});

type Found = { id: string; role: string; status: string };
const findMember = async (c: Context<Env>) => await drizzle(c.env.DB).get<Found | undefined>(sql`SELECT id, role, status FROM memberships WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${c.req.param('memberId')}`) ?? fail(404, 'Team member not found');

team.get('/:memberId', requireManager, async c => {
  const { id } = await findMember(c);
  const db = drizzle(c.env.DB);
  const { workspaceId, role } = c.var.member;
  const theirs = sql`j.archived_at IS NULL AND EXISTS (SELECT 1 FROM job_assignments t WHERE t.workspace_id = j.workspace_id AND t.job_id = j.id AND t.membership_id = ${id})`;
  const [[member], jobs, completed, wages] = await Promise.all([
    employees(c, id),
    jobRows(db, c.var.member, sql`${theirs} AND ${OPEN}`, sql`ORDER BY j.scheduled_start IS NULL, j.scheduled_start LIMIT 50`),
    jobRows(db, c.var.member, sql`${theirs} AND ${STATUS} = 'completed'`, sql`ORDER BY j.completed_at DESC LIMIT 5`),
    role === 'owner' ? db.all<PayRate>(sql`SELECT effective_from AS "from", hourly_cents, currency FROM private_wages WHERE workspace_id = ${workspaceId} AND membership_id = ${id} ORDER BY effective_from DESC`) : undefined,
  ]);
  return c.json<EmployeeProfile>({ member: member!, jobs, completed, wages });
});

team.put('/:memberId', requireOwner, async c => {
  const input = await readBody(c, person.extend({ role: roleSchema.optional() }));
  const member = await findMember(c);
  if (input.role && member.role === 'owner') fail(403, 'The owner’s role cannot be changed', 'role');
  const role = input.role ?? member.role;
  await batch(c.env.DB, [
    sql`UPDATE memberships SET role = ${role}, job_title = ${input.jobTitle || null}, phone = ${input.phone || null} WHERE workspace_id = ${c.var.member.workspaceId} AND id = ${member.id}`,
    audit(c, role === member.role ? 'member.updated' : 'member.role_changed', 'workspace', member.id),
  ]);
  return c.json({ id: member.id });
});

/** People are deactivated, never deleted, so finished jobs, notes and photos keep their name. Access ends with the next request. */
team.post('/:memberId/active', requireOwner, async c => {
  const { active } = await readBody(c, z.object({ active: z.boolean() }));
  const member = await findMember(c);
  if (member.role === 'owner') fail(403, 'The owner cannot be deactivated');
  const { workspaceId } = c.var.member;
  if ((member.status === 'active') === active) return c.json({ active });
  const mine = sql`workspace_id = ${workspaceId} AND id = ${member.id}`;
  const now = new Date().toISOString();
  await batch(c.env.DB, active ? [
    // An open invitation for the same person would keep a second seat.
    sql`UPDATE invitations SET revoked_at = ${now} WHERE workspace_id = ${workspaceId} AND accepted_at IS NULL AND revoked_at IS NULL AND email_normalized = (SELECT u.email_normalized FROM memberships m JOIN users u ON u.id = m.user_id WHERE m.id = ${member.id})`,
    sql`UPDATE memberships SET status = CASE WHEN status = 'active' OR ${seatFree(workspaceId, now)} THEN 'active' END WHERE ${mine}`,
    audit(c, 'member.reactivated', 'workspace', member.id),
  ] : [
    sql`UPDATE memberships SET status = 'removed' WHERE ${mine}`,
    sql`DELETE FROM job_assignments WHERE workspace_id = ${workspaceId} AND membership_id = ${member.id} AND job_id IN (SELECT j.id FROM jobs j WHERE j.workspace_id = ${workspaceId} AND ${OPEN})`,
    audit(c, 'member.deactivated', 'workspace', member.id),
  ]).catch(error => { if (String(error).includes('memberships.status')) noSeats(); throw error; });
  return c.json({ active });
});

/** One rate for each day it starts on. Sending null removes the rate that started that day. */
team.put('/:memberId/wage', requireOwner, async c => {
  const { from, hourlyCents } = await readBody(c, z.object({
    from: z.string().regex(/^20\d\d-\d\d-\d\d$/, 'Choose a valid date').refine(d => !Number.isNaN(Date.parse(d)) && new Date(d).toISOString().startsWith(d), 'Choose a valid date'),
    hourlyCents: centsSchema.refine(n => n > 0, 'Enter an amount above zero').nullable(),
  }));
  const { id } = await findMember(c);
  const { workspaceId } = c.var.member;
  await batch(c.env.DB, [
    hourlyCents === null ? sql`DELETE FROM private_wages WHERE workspace_id = ${workspaceId} AND membership_id = ${id} AND effective_from = ${from}`
      : sql`INSERT INTO private_wages(id, workspace_id, membership_id, hourly_cents, currency, effective_from) SELECT ${crypto.randomUUID()}, id, ${id}, ${hourlyCents}, currency, ${from} FROM workspaces WHERE id = ${workspaceId}
        ON CONFLICT(workspace_id, membership_id, effective_from) DO UPDATE SET hourly_cents = excluded.hourly_cents, currency = excluded.currency`,
    audit(c, 'wage.updated', 'workspace', id),
  ]);
  return c.json({ id });
});
export default team;

/**
 * Joining. Outside the workspace routes because the person is not a member yet: the link proves the invitation, and their verified
 * login must have the invited address, so a forwarded link is useless to anyone else.
 */
export const invitations = new Hono<Env>();
invitations.use('*', requireUser, async (c, next) => { c.header('Cache-Control', 'no-store'); await next(); });

type Invite = { id: string; workspace_id: string; business: string; display_name: string | null; role: StaffRole };
async function findInvite(c: Context<Env>, token: string): Promise<Invite> {
  const now = new Date().toISOString();
  const { id: userId, email } = c.var.user;
  const i = await drizzle(c.env.DB).get<(Invite & { email_normalized: string; accepted_at: string | null; revoked_at: string | null; expires_at: string; member: number }) | undefined>(sql`
    SELECT i.id, i.workspace_id, w.name AS business, i.display_name, i.role, i.email_normalized, i.accepted_at, i.revoked_at, i.expires_at,
      EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = i.workspace_id AND m.user_id = ${userId} AND m.status = 'active') AS member
    FROM invitations i JOIN workspaces w ON w.id = i.workspace_id WHERE i.token_hash = ${await sha256(token)} AND w.archived_at IS NULL`) ?? fail(404, 'This invitation link is not valid. Ask for a new one.');
  // Said before anything else, so a stranger with the link learns nothing about the business.
  if (i.email_normalized !== email) fail(403, 'This invitation was sent to a different email address. Log in with the address it was made for.', 'email');
  if (i.member) fail(409, `You are already on the team at ${i.business}.`);
  if (i.accepted_at) fail(410, 'This invitation was already used. Ask for a new one.');
  if (i.revoked_at) fail(410, 'This invitation was cancelled. Ask for a new one.');
  if (i.expires_at <= now) fail(410, 'This invitation has expired. Ask for a new one.');
  return i;
}
const tokenSchema = z.object({ token: z.string().max(200) });

invitations.post('/lookup', async c => {
  const i = await findInvite(c, (await readBody(c, tokenSchema)).token);
  return c.json<InvitePreview>({ workspaceId: i.workspace_id, business: i.business, name: i.display_name ?? c.var.user.displayName, role: i.role });
});
invitations.post('/accept', async c => {
  const { token, name } = await readBody(c, tokenSchema.extend({ name: nameSchema }));
  const i = await findInvite(c, token);
  const { id: userId } = c.var.user;
  const now = new Date().toISOString();
  // Everything is checked again inside the write: if anything changed since, the role becomes NULL, which the column refuses, and nothing is saved.
  await batch(c.env.DB, [
    sql`UPDATE invitations SET accepted_at = ${now}, role = CASE WHEN ${usable(now)} AND ${used(i.workspace_id)} < ${limit(i.workspace_id)}
      AND NOT EXISTS (SELECT 1 FROM memberships m WHERE m.workspace_id = invitations.workspace_id AND m.user_id = ${userId} AND m.status = 'active') THEN role END WHERE id = ${i.id}`,
    sql`INSERT INTO memberships(id, workspace_id, user_id, role, job_title, phone) SELECT ${crypto.randomUUID()}, workspace_id, ${userId}, role, job_title, phone FROM invitations WHERE id = ${i.id}
      ON CONFLICT(workspace_id, user_id) DO UPDATE SET status = 'active', role = excluded.role, job_title = excluded.job_title, phone = excluded.phone`,
    sql`UPDATE users SET display_name = ${name} WHERE id = ${userId}`,
    sql`INSERT INTO audit_logs(id, workspace_id, actor_user_id, action, entity_type, entity_id) VALUES (${crypto.randomUUID()}, ${i.workspace_id}, ${userId}, 'member.joined', 'workspace', ${i.id})`,
  ]).catch(async error => {
    if (!String(error).includes('invitations.role')) throw error;
    await findInvite(c, token); // says what changed
    fail(422, `${i.business} has no free seat right now. Ask the owner to make room, then open this link again.`);
  });
  return c.json({ workspaceId: i.workspace_id }, 201);
});
