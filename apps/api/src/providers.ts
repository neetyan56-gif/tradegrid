import type { Context } from 'hono';
import { z } from 'zod';
import { COST_CATEGORIES, MESSAGE_KINDS, URGENCIES, type ProviderId, type ProviderInfo } from '@tradegrid/shared';
import type { Env } from './env';
import { CreditError, finalize, release, reserve, type CreditProblem } from './credits';
import { fail } from './member';
import { sampleDataAllowed } from './sample';
import { ProviderError, type Maker, type ProviderProblem, type Providers } from './providerTypes';
import { simulated } from './simulated';

const text = (max: number) => z.string().trim().min(1).max(max);
/** AI must never sound like an inspector or a diagnosis, whatever it was asked. */
const VERDICT = /\b(safe to (use|stay|enter|touch)|is safe|certif\w*|passe[sd] (the |an? )?(inspection|test|check)|up to code|code.compliant|inspection (ok|complete\w*)|diagnos\w*|guarantee\w*)\b/i;
const REPAIR = /\b(unscrew|rewire|solder|open the panel|remove the (cover|panel)|turn (the )?gas (back )?on|relight|climb|cut the|replace the (valve|breaker|wire) yourself)\b/i;
const plain = (max: number) => text(max).refine(s => !VERDICT.test(s), 'sounds like a verdict').refine(s => !REPAIR.test(s), 'gives repair instructions');
export const schemas = {
  understand: z.object({ kind: z.enum(MESSAGE_KINDS), service: z.string().max(80).nullable(), urgency: z.enum(URGENCIES), summary: text(300), reply: z.string().trim().max(1000).refine(s => !VERDICT.test(s) && !REPAIR.test(s), 'unsafe reply') }).strict(),
  invoiceWords: z.object({ work: text(2000), lines: z.array(z.object({ recordId: z.string().max(200), description: text(200) }).strict()).max(50) }).strict(),
  observe: z.object({ observations: z.array(z.object({ text: plain(200), x: z.number().min(0).max(1), y: z.number().min(0).max(1), unsure: z.boolean() }).strict()).min(1).max(8), questions: z.array(plain(200)).max(5) }).strict(),
  receipt: z.object({
    supplier: z.string().max(120), date: z.string().regex(/^20\d\d-\d\d-\d\d$/), items: z.array(z.object({ name: text(200), cents: z.number().int().min(0).max(1_000_000_000) }).strict()).max(200),
    taxCents: z.number().int().min(0).max(1_000_000_000), totalCents: z.number().int().min(0).max(1_000_000_000), category: z.enum(COST_CATEGORIES), unsure: z.array(z.enum(['supplier', 'date', 'taxCents', 'totalCents'])).max(4),
  }).strict(),
  transcript: z.object({ text: z.string().max(20_000), language: z.string().max(20) }).strict(),
  callEvent: z.object({ callId: text(200), type: z.enum(['started', 'speech', 'ended']), from: z.string().max(40).nullable(), text: z.string().max(4000).nullable(), seconds: z.number().int().min(0).nullable() }).strict(),
  messages: z.array(z.object({ externalId: text(200), channel: z.enum(['email', 'facebook', 'instagram']), sender: text(120), contact: z.string().max(254), subject: z.string().max(300).nullable(), body: text(8000), receivedAt: z.string().datetime() }).strict()).max(50),
};

const RETRY: ProviderProblem[] = ['timeout', 'busy', 'unavailable'];
const sleep = (ms: number) => new Promise<void>(done => setTimeout(done, ms));

/** One question to a provider: a time limit, up to three tries for faults that may pass, and an answer that fits the schema or none. */
export async function ask<S extends z.ZodTypeAny>(schema: S, question: (signal: AbortSignal) => Promise<unknown>, { timeoutMs = 15_000, tries = 3, wait = sleep } = {}): Promise<z.output<S>> {
  for (let attempt = 1; ; attempt++) {
    const stop = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    try {
      const late = new Promise<never>((_, reject) => { timer = setTimeout(() => { reject(new ProviderError('timeout')); stop.abort(); }, timeoutMs); });
      const answer = schema.safeParse(await Promise.race([question(stop.signal), late]));
      if (!answer.success) throw new ProviderError('invalid_output', answer.error.issues.map(i => `${i.path.join('.')}: ${i.code}`).join(', ').slice(0, 300));
      return answer.data;
    } catch (error) {
      const problem = error instanceof ProviderError ? error : new ProviderError('unavailable', (error as Error)?.name);
      if (attempt >= tries || !RETRY.includes(problem.code)) throw problem;
      await wait(250 * 4 ** (attempt - 1));
    } finally { clearTimeout(timer); }
  }
}

const CREDIT_TEXT: Record<CreditProblem, [400 | 409 | 422 | 429, string]> = {
  not_entitled: [422, 'Your plan does not include this AI feature'], switched_off: [422, 'Turn this AI feature on first'], not_enough: [422, 'There are not enough AI credits left for this. Nothing was used.'],
  duplicate: [409, 'This was already processed. Nothing was charged twice.'], too_fast: [429, 'Too many AI requests at once. Wait a minute, then try again.'],
};
const PROVIDER_TEXT: Record<ProviderProblem, [502 | 503, string]> = {
  timeout: [503, 'The AI service took too long. No credits were used. Try again.'], busy: [503, 'The AI service is busy. No credits were used. Try again in a minute.'], unavailable: [503, 'The AI service is not available. No credits were used. Try again later.'],
  refused: [502, 'The AI service would not answer this. No credits were used. Continue by hand.'], invalid_output: [502, 'The AI answer could not be trusted, so it was not used. No credits were used. Continue by hand.'],
};
/**
 * The only way routes may use a provider. A real one costs credits: set aside first, spent once the answer passed every check, and given
 * back when anything fails. A simulated one never touches credits. `use` runs before credits are spent, so a refused answer stays free.
 */
export async function useProvider<S extends z.ZodTypeAny, T>(c: Context<Env>, provider: Maker, meter: { featureId: string; units: number; key: string }, schema: S, question: (signal: AbortSignal) => Promise<unknown>, use: (answer: z.output<S>) => T, options?: Parameters<typeof ask>[2]): Promise<T> {
  const { workspaceId } = c.var.member;
  let run: Awaited<ReturnType<typeof reserve>> | null = null;
  try {
    run = provider.simulated ? null : await reserve(c.env.DB, workspaceId, meter);
    const result = use(await ask(schema, question, options));
    if (run) await finalize(c.env.DB, workspaceId, run, meter.units);
    return result;
  } catch (error) {
    if (run) await release(c.env.DB, workspaceId, run.id, error instanceof ProviderError ? error.code : 'failed');
    if (error instanceof CreditError) return fail(...CREDIT_TEXT[error.code]);
    if (error instanceof ProviderError) { console.error('AI provider:', error.code, error.detail); return fail(...PROVIDER_TEXT[error.code]); }
    throw error;
  }
}

/** No AI company is approved, so there are only simulations, and only where sample data may exist. An adapter for a real one is chosen here. */
const NONE: Providers = { language: null, vision: null, receipts: null, speech: null, telephony: null, messages: null };
export const providersOf = (env: Env['Bindings']): Providers => (sampleDataAllowed(env.APP_ORIGIN) ? { ...NONE, ...simulated } : NONE);

const CATALOG: [ProviderId, string, string, string[]][] = [
  ['language', 'Language model', 'Understanding calls and messages, wording documents and reports', ['An approved company and monthly limit', 'AI_LANGUAGE_KEY as a Worker secret']],
  ['vision', 'Picture analysis', 'Describing what Live Vision shows', ['An approved company and monthly limit', 'AI_VISION_KEY as a Worker secret', 'Customer consent wording']],
  ['receipts', 'Receipt reading', 'Reading the supplier, date and totals from a photo', ['An approved company and monthly limit', 'AI_RECEIPTS_KEY as a Worker secret']],
  ['speech', 'Speech to text', 'Writing down walkthrough recordings and calls', ['An approved company and monthly limit', 'AI_SPEECH_KEY as a Worker secret', 'Consent to be recorded, which differs by province and state']],
  ['telephony', 'Phone line', 'Answering real calls', ['A phone company, a number and a monthly limit', 'TELEPHONY_KEY and TELEPHONY_SIGNING_SECRET as Worker secrets', 'A tested way to reach a person in an emergency']],
  ['messages', 'Email and social accounts', 'Reading new customer messages', ['Permission for read-only access, given by each business', 'App review by each social network', 'Encrypted storage for access tokens']],
];
export const providerList = (env: Env['Bindings']): ProviderInfo[] => { const now = providersOf(env); return CATALOG.map(([id, name, usedFor, needs]) => ({ id, name, usedFor, needs, state: now[id]?.simulated ? 'simulated' : 'not_connected' })); };
