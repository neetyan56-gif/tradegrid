import type { JobRow, JobStatus, Role } from './index';
import { addDays, localDate, parseTime } from './time';

export const INVITE_DAYS = 7;
/** What an owner may give someone. A business has one owner, set when it is created. */
export const STAFF_ROLES = ['employee', 'manager'] as const;
export type StaffRole = typeof STAFF_ROLES[number];
export interface InviteInput { name: string; email: string; role: StaffRole; jobTitle: string; phone: string }
export interface Invitation { id: string; name: string; email: string; role: StaffRole; job_title: string | null; phone: string | null; expires_at: string; expired: boolean }
export interface InvitePreview { workspaceId: string; business: string; name: string; role: StaffRole }

export interface Visit { id: string; title: string; status: JobStatus; start: string | null; end: string | null }
/** `week` is booked minutes for each of the next seven local days, today first. */
export interface Availability { state: 'working' | 'booked' | 'free'; visit: Visit | null; week: number[]; open_jobs: number }
export interface Employee {
  id: string; name: string; role: Role; active: boolean; job_title: string | null; phone: string | null; sample: number;
  /** null for everyone but the owner */
  email: string | null;
  availability: Availability;
}
export interface TeamDirectory {
  /** held: seats kept for invitations that can still be accepted. limit: null when agreed with the plan. */
  seats: { used: number; held: number; limit: number | null };
  members: Employee[];
  /** null for everyone but the owner */
  invitations: Invitation[] | null;
}
export interface PayRate { from: string; hourly_cents: number; currency: string }
/** `wages` is sent to the owner only. */
export interface EmployeeProfile { member: Employee; jobs: JobRow[]; completed: JobRow[]; wages?: PayRate[] }

export interface WorkDayJob extends JobRow { description: string | null; customer_phone: string | null; notes: number; materials: number; photos: number }
export interface WorkDay { today: string; open: WorkDayJob[]; upcoming: WorkDayJob[]; done: JobRow[] }

/** Worked out only from saved jobs: what is in progress, what is booked, and when. Nobody's location or clock is involved. */
export function availability(visits: Visit[], now: number, timezone: string): Availability {
  const today = localDate(now, timezone);
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i));
  const booked = visits.filter(v => v.start && ['scheduled', 'in_progress'].includes(v.status)).sort((a, b) => parseTime(a.start!) - parseTime(b.start!));
  const endOf = (v: Visit) => parseTime(v.end ?? v.start!);
  const week = days.map(d => booked.reduce((sum, v) => (localDate(parseTime(v.start!), timezone) === d ? sum + (endOf(v) - parseTime(v.start!)) / 60_000 : sum), 0));
  const working = visits.find(v => v.status === 'in_progress');
  const next = booked.find(v => v.status === 'scheduled' && endOf(v) > now);
  const state = working ? 'working' : next && localDate(parseTime(next.start!), timezone) <= today ? 'booked' : 'free';
  return { state, visit: working ?? next ?? null, week, open_jobs: visits.length };
}

export type LabourCost =
  | { known: true; low_cents: number; high_cents: number; currency: string }
  | { known: false; reason: 'no_hours' | 'nobody' | 'missing_rate' | 'currencies' };
/**
 * Hours are one total for the job, so who worked how long is unknown. The cost is exact only when everyone assigned earns the same;
 * otherwise it lies between "all at the lowest rate" and "all at the highest". The hours are never divided between people.
 */
export function labourCost(minutes: number, rates: { hourly_cents: number | null; currency: string | null }[]): LabourCost {
  const no = (reason: Extract<LabourCost, { known: false }>['reason']): LabourCost => ({ known: false, reason });
  if (!minutes) return no('no_hours');
  if (!rates.length) return no('nobody');
  if (rates.some(r => r.hourly_cents === null)) return no('missing_rate');
  if (new Set(rates.map(r => r.currency)).size > 1) return no('currencies');
  const cents = rates.map(r => r.hourly_cents!);
  const cost = (rate: number) => Math.round(rate * minutes / 60);
  return { known: true, low_cents: cost(Math.min(...cents)), high_cents: cost(Math.max(...cents)), currency: rates[0]!.currency! };
}
