import type { BookingStatus } from './connect';
import type { Address, InvoiceSuggestion } from './index';
import { addDays, localDate, localTime, toInstant } from './time';

/* Safety. Fixed rules, not AI, so a wrong or missing AI answer can never lower the urgency. */
export const URGENCIES = ['normal', 'urgent', 'emergency'] as const;
export type Urgency = typeof URGENCIES[number];
export interface Safety { urgency: Urgency; hazard: string | null; /** What the customer is told. Only ever: get away, and who to call. Never how to repair something. */ advice: string | null }
const HAZARDS: [string, RegExp, string][] = [
  ['Someone may be hurt', /\b(injur\w*|unconscious|bleeding|not breathing|can.?t breathe|trapped|electrocuted|chest pain)\b/i, 'If anyone is hurt or in danger, call 911 now. Do not wait for us.'],
  ['Possible gas or carbon monoxide', /\bsmell\w*\b.{0,25}\bgas\b|\bgas\b.{0,25}\b(smell\w*|leak\w*|odou?r|hiss\w*)|\brotten eggs?\b|\bcarbon monoxide\b|\bco (alarm|detector)\b/i, 'Please get everyone out now. Do not touch switches or use anything with a flame. From outside, call 911 or your gas company’s emergency line.'],
  ['Possible fire', /\b(on fire|flames?|fire (in|at|behind)|smoke (from|coming|in)|smoking)\b/i, 'Please get everyone out now and call 911 from outside.'],
  ['Possible electrical danger', /\b(spark\w*|burning smell|smell\w* (of )?burning|exposed wires?|bare wires?|live wires?|downed (power )?line|electric(al)? shock|got a shock|buzzing panel|scorch\w*)\b|\bwater\b.{0,40}\b(panel|outlets?|sockets?|breakers?|electrical)\b/i, 'Keep everyone away from it and do not touch anything electrical. If you see smoke or flames, or someone got a shock, leave and call 911.'],
  ['Possible structural danger', /\b(ceiling|roof|wall|beam|floor|deck|porch|balcony|stairs?|foundation|chimney|tree|scaffold\w*|trench)\b.{0,40}\b(sagg\w*|bulg\w*|collaps\w*|cav(ed|ing)|fall(ing|en)|fell|giving way|about to (fall|go)|leaning)\b/i, 'Keep everyone out of that area and away from underneath it. If anyone is at risk, leave the building and call 911.'],
];
const URGENT = /\b(burst|flood\w*|pouring|gushing|everywhere|overflow\w*|sewage|backing up|no (heat|heating|water|hot water|power|cooling)|water (is )?(coming|running) (through|down|in)|leak\w* (badly|fast|through)|emergency|urgent\w*|right away|asap)\b/i;
/** Reads the customer's own words. It would rather raise an alarm too often than miss one. */
export function assess(text: string): Safety {
  const found = HAZARDS.find(([, pattern]) => pattern.test(text));
  return found ? { urgency: 'emergency', hazard: found[0], advice: found[2] } : { urgency: URGENT.test(text) ? 'urgent' : 'normal', hazard: null, advice: null };
}
export const moreUrgent = (a: Urgency, b: Urgency) => (URGENCIES.indexOf(a) >= URGENCIES.indexOf(b) ? a : b);

/** The offered service that shares the most words with what the customer said, or null when none does. */
export function matchService(text: string, services: string[]) {
  const stems = (s: string) => new Set((s.toLowerCase().match(/[a-z]{4,}/g) ?? []).map(w => w.slice(0, 4)));
  const said = stems(text);
  const scored = services.map(name => ({ name, score: [...stems(name)].filter(s => said.has(s)).length })).sort((a, b) => b.score - a.score);
  return scored[0]?.score ? scored[0].name : null;
}
/** Takes contact details and long numbers out of a text before any AI service sees it. They are not needed to sort it. */
export const withoutContacts = (text: string) => text.replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, '[email]').replace(/\+?\d[\d\s().-]{6,}\d/g, '[number]').replace(/https?:\/\/\S+/g, '[link]');

/* When the receptionist answers */
export interface DayHours { from: string; to: string }
/** days: 0 is Monday. A window may run past midnight, and then belongs to the day it starts. */
export interface CoverageWindow { name: string; days: number[]; from: string; to: string; answer: boolean }
export const COVERAGES = ['working', 'sleep', 'continuous'] as const;
export type Coverage = typeof COVERAGES[number];
export interface ReceptionistSettings {
  hours: (DayHours | null)[];
  coverage: Coverage;
  windows: CoverageWindow[];
  greeting: string; services: string[]; areas: string[];
  appointments: { offer: boolean; minutes: number; noticeHours: number };
  urgent: { alert: boolean; phone: string };
  summary: 'short' | 'full';
}
export const WEEKDAYS = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'] as const;
export const weekdayOf = (date: string) => (new Date(`${date}T00:00:00Z`).getUTCDay() + 6) % 7;
export interface CoverageNow { answers: boolean; mode: 'working' | 'sleep' | 'window'; window: string | null }
/** A custom window wins over the normal hours. Otherwise open hours are working mode and every other time is sleep mode. */
export function coverageAt(s: Pick<ReceptionistSettings, 'hours' | 'coverage' | 'windows'>, weekday: number, time: string): CoverageNow {
  const before = (weekday + 6) % 7;
  const window = s.windows.find(w => (w.from < w.to ? w.days.includes(weekday) && time >= w.from && time < w.to : (w.days.includes(weekday) && time >= w.from) || (w.days.includes(before) && time < w.to)));
  if (window) return { answers: window.answer, mode: 'window', window: window.name };
  const hours = s.hours[weekday];
  return hours && time >= hours.from && time < hours.to ? { answers: s.coverage !== 'sleep', mode: 'working', window: null } : { answers: s.coverage !== 'working', mode: 'sleep', window: null };
}
/**
 * The first free time on each of the next days, at most two. The receptionist offers these and never books them.
 * shortcut: any scheduled job makes that time busy, look at each person's calendar once the receptionist knows who can take the work.
 */
export function openings(s: Pick<ReceptionistSettings, 'hours' | 'appointments'>, busy: { start: number; end: number }[], now: number, timezone: string) {
  const found: { date: string; time: string }[] = [];
  const length = s.appointments.minutes * 60_000;
  const today = localDate(now, timezone);
  for (let d = 0; d < 14 && found.length < 2; d++) {
    const date = addDays(today, d);
    const hours = s.hours[weekdayOf(date)];
    if (!hours) continue;
    const end = Date.parse(toInstant(date, hours.to, timezone));
    for (let at = Date.parse(toInstant(date, hours.from, timezone)); at + length <= end; at += 30 * 60_000) {
      if (at < now + s.appointments.noticeHours * 3_600_000 || busy.some(b => at < b.end && at + length > b.start)) continue;
      found.push({ date, time: localTime(at, timezone) });
      break;
    }
  }
  return found;
}

/* Requests waiting for the owner */
export const REQUEST_SOURCES = ['phone', 'vision', 'email', 'social', 'marketplace', 'referral', 'opportunity'] as const;
export type RequestSource = typeof REQUEST_SOURCES[number];
export interface RequestDetails {
  name: string; phone: string; email: string; address: Address | null;
  service: string | null; /** null: there is no list to compare with. */ offered: boolean | null; inArea: boolean | null;
  urgency: Urgency; hazard: string | null; advice: string | null; preferred: { date: string; time: string } | null; summary: string;
}
export interface RequestRow {
  id: string; source: RequestSource; status: 'needs_review' | 'rejected' | 'converted'; description: string; created_at: string; sample: number;
  details: RequestDetails; job_id: string | null; /** For a Marketplace request: what was answered there. */ booking: BookingStatus | null; /** A customer already on the list with this phone or email. */ match: { id: string; name: string } | null;
}

/* The demonstration call */
export const CALL_STEPS = [['greeting', 'Greets the caller'], ['problem', 'Listens to the problem'], ['safety', 'Checks for danger'], ['contact', 'Takes contact details'], ['place', 'Takes the address'], ['schedule', 'Checks your calendar'], ['request', 'Writes the request'], ['queue', 'Puts it in your queue']] as const;
export type CallStep = typeof CALL_STEPS[number][0];
export interface CallTurn { who: 'receptionist' | 'caller' | 'check'; text: string; /** Seconds from the start. */ at: number; step: CallStep }
export interface CallScenario { id: string; title: string; note: string; time: string; problem: string }
export interface CallRecord { id: string; created_at: string; title: string; time: string; mode: CoverageNow; turns: CallTurn[]; seconds: number; summary: string; request_id: string; sample: number }
export interface ReceptionistInfo { settings: ReceptionistSettings; saved: boolean; simulation: boolean; scenarios: CallScenario[]; calls: CallRecord[] }
export type CallResult = { answered: false; reason: CoverageNow } | { answered: true; call: CallRecord; request: RequestRow };

/* Inbox */
export const MESSAGE_KINDS = ['request', 'question', 'no_action', 'spam'] as const;
export type MessageKind = typeof MESSAGE_KINDS[number];
export interface InboxMessage {
  id: string; channel: 'email' | 'facebook' | 'instagram'; sender: string; contact: string; subject: string | null; body: string; received_at: string; sample: number;
  status: 'new' | 'dismissed' | 'spam' | 'converted'; kind: MessageKind; service: string | null; safety: Safety; summary: string; reply: string; reply_approved_at: string | null; request: RequestRow | null;
}
export interface InboxInfo { simulation: boolean; messages: InboxMessage[] }

/* Live Vision */
export interface VisionScene { id: string; title: string; problem: string; customer: string; phone: string }
export interface SceneObservation { text: string; /** Where in the picture, from 0 to 1. */ x: number; y: number; unsure: boolean }
export const VISION_OUTCOMES = ['visit', 'callback', 'emergency'] as const;
export type VisionOutcome = typeof VISION_OUTCOMES[number];
export interface VisionSession { id: string; created_at: string; title: string; customer: string; problem: string; observations: { text: string; by: 'simulated' | 'contractor' }[]; notes: string; outcome: VisionOutcome; safety: Safety; summary: string; seconds: number; request_id: string; sample: number }
export interface VisionInfo { simulation: boolean; scenes: VisionScene[]; sessions: VisionSession[] }
export interface VisionAnswer { observations: SceneObservation[]; questions: string[]; safety: Safety }

/* Overview */
export type ProviderId = 'language' | 'vision' | 'receipts' | 'speech' | 'telephony' | 'messages';
export interface ProviderInfo { id: ProviderId; name: string; usedFor: string; state: 'simulated' | 'not_connected'; needs: string[] }
export interface ProcessingRow { at: string; kind: 'receptionist' | 'vision' | 'inbox' | 'report' | 'run'; label: string; outcome: string; credits: number; simulated: number }
export interface IntelligenceInfo { simulation: boolean; waiting: number; providers: ProviderInfo[]; history: ProcessingRow[] }
export interface CreditHistory {
  periods: { period_start: string; period_end: string; granted: number; spent: number; reserved: number }[];
  entries: { at: string; type: 'grant' | 'reserve' | 'finalize' | 'release' | 'adjustment'; credits: number; feature: string | null }[];
}
/** Every line of an assisted draft names the record it came from, and everything that could not be filled in is listed. */
export interface InvoiceAssist extends InvoiceSuggestion { assist: { sources: string[]; missing: string[] } }
/** What a language model makes of a customer's words, once it passed every check. */
export interface Understanding { kind: MessageKind; service: string | null; urgency: Urgency; summary: string; reply: string }
