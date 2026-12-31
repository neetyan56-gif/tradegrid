import type { JobStatus } from './index';

export const PHOTO_CATEGORIES = ['before', 'progress', 'after', 'issue', 'inspection', 'materials', 'other'] as const;
export type PhotoCategory = typeof PHOTO_CATEGORIES[number];
/** Safety limits per file, not a storage allowance. The camera's own pictures are far smaller. */
export const PHOTO_MAX_BYTES = 10 * 1024 * 1024;
export const THUMB_MAX_BYTES = 512 * 1024;
export const CAPTION_MAX = 500;

export interface Photo {
  id: string; job_id: string; job_number: number | null; job_title: string; category: PhotoCategory; caption: string | null;
  taken_at: string; uploaded_at: string; uploader: string | null; sample: number; can_edit: number;
}
/** cloud: private cloud storage. local: a simulation on a developer's computer. none: nothing can be uploaded yet. */
export type PhotoStorage = 'cloud' | 'local' | 'none';
export interface PhotoFilters { jobs: { id: string; number: number | null; title: string }[]; people: { id: string; name: string }[] }
export interface PhotoSetup { storage: PhotoStorage; deviceKey: string }
export interface PhotoJob {
  id: string; number: number | null; title: string; customer_name: string; address: string | null; status: JobStatus;
  scheduled_start: string | null; latitude: number | null; longitude: number | null; assigned: number; sample: number;
}

export const REPORT_SECTIONS = [['summary', 'Project summary'], ['completed', 'Completed work'], ['outstanding', 'Outstanding work'], ['issues', 'Observed issues'], ['materials', 'Materials'], ['nextSteps', 'Next steps']] as const;
export type ReportSection = typeof REPORT_SECTIONS[number][0];
export type ReportText = Record<ReportSection, string>;
export interface JobReport { id: string; approved_by: string; created_at: string; text: ReportText; photoIds: string[]; missingPhotos: number }

/** One thing a person said or typed on a walkthrough. */
export interface Observation { section: ReportSection; text: string }
export const SECTION_FOR: Record<PhotoCategory, ReportSection> = { before: 'outstanding', progress: 'completed', after: 'completed', issue: 'issues', inspection: 'outstanding', materials: 'materials', other: 'outstanding' };
/**
 * Simulated AI: sorts the person's own words under the headings they chose and adds nothing.
 * shortcut: no wording is improved, replace when an AI provider is approved.
 */
export function draftReport(facts: string, observations: Observation[]): ReportText {
  const under = (section: ReportSection) => observations.filter(o => o.section === section && o.text.trim()).map(o => `- ${o.text.trim()}`).join('\n');
  return { summary: [facts, under('summary')].filter(Boolean).join('\n'), completed: under('completed'), outstanding: under('outstanding'), issues: under('issues'), materials: under('materials'), nextSteps: under('nextSteps') };
}

export interface Position { latitude: number; longitude: number; accuracy: number }
/** Metres between two points on the earth. */
export function distance(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const h = Math.sin((b.latitude - a.latitude) * rad / 2) ** 2 + Math.cos(a.latitude * rad) * Math.cos(b.latitude * rad) * Math.sin((b.longitude - a.longitude) * rad / 2) ** 2;
  return 2 * 6_371_000 * Math.asin(Math.min(1, Math.sqrt(h)));
}
/** A site counts as "here" within this many metres, plus however unsure the phone is. */
const NEARBY = 200;
/** Above this many metres of uncertainty a suggestion would be a guess. */
export const MAX_UNCERTAINTY = 300;
export type JobMatch = { job: PhotoJob; metres: number };
/**
 * Jobs at the place the phone reports, best first: the person's own, then work in progress, then the nearest.
 * These are suggestions only. The person always confirms one.
 */
export function suggestJobs(at: Position, jobs: PhotoJob[]): { matches: JobMatch[]; problem?: 'inaccurate' | 'no_coordinates' | 'none_near' } {
  if (!(at.accuracy <= MAX_UNCERTAINTY)) return { matches: [], problem: 'inaccurate' };
  const located = jobs.flatMap(job => (job.latitude === null || job.longitude === null ? [] : [{ job, metres: distance(at, { latitude: job.latitude, longitude: job.longitude }) }]));
  if (!located.length) return { matches: [], problem: 'no_coordinates' };
  const active = (m: JobMatch) => Number(m.job.status === 'in_progress');
  const matches = located.filter(m => m.metres <= NEARBY + at.accuracy).sort((a, b) => b.job.assigned - a.job.assigned || active(b) - active(a) || a.metres - b.metres).slice(0, 3);
  return matches.length ? { matches } : { matches, problem: 'none_near' };
}
