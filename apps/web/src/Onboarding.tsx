import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { Navigate } from 'react-router-dom';
import { fitsTeam, isEntitled, recommendPlan, type Catalog, type OnboardingInput } from '@tradegrid/shared';
import SetupLayout from './SetupLayout';
import { api, SignOutButton, useSession } from './session';
import { priceLabel, useCatalog } from './useCatalog';
import { FEATURE_TEXT, TRADE_ICONS, TRADE_REASONS } from './trades';

const localZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
const ZONES = [...new Set([localZone, ...Intl.supportedValuesOf('timeZone')])];
const HEADINGS: Record<number, [string, string]> = {
  2: ['What’s your trade?', 'We’ll tailor features and AI credits to how your trade works.'],
  3: ['Tell us about your business', 'These details appear on your dashboard.'],
  4: ['How big is the operation?', 'We use this to suggest the smallest plan that fits.'],
  5: ['Pick your features', 'Based on your trade. Turn on only what you’ll use.'],
  6: ['Choose a plan', 'All prices are in US dollars per month. You can pick any plan that fits your team.'],
  7: ['Ready to create your workspace', 'Check the details, then create it.'],
};
type Draft = { step: number; input: OnboardingInput };
const EMPTY: Draft = { step: 2, input: { name: '', tradeId: '', serviceArea: '', timezone: localZone, currency: 'CAD', teamSize: 1, monthlyJobs: 10, planId: '', featureIds: [] } };

export default function Onboarding() {
  const { session, error: sessionError, refresh } = useSession();
  const { catalog, error: catalogError } = useCatalog();
  const storageKey = `tg-onboarding-${session!.user!.id}`;
  const [{ step, input }, setDraft] = useState<Draft>(() => {
    try { const saved = JSON.parse(sessionStorage.getItem(storageKey)!) as Draft | null; return saved?.input && HEADINGS[saved.step] ? saved : EMPTY; } catch { return EMPTY; }
  });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { try { sessionStorage.setItem(storageKey, JSON.stringify({ step, input })); } catch { /* the draft just won't survive a reload */ } }, [storageKey, step, input]);
  useEffect(() => { heading.current?.focus(); window.scrollTo(0, 0); }, [step]);

  const set = (patch: Partial<OnboardingInput>) => setDraft(d => ({ ...d, input: { ...d.input, ...patch } }));
  const go = (to: number) => { setError(''); setDraft(d => ({ ...d, step: to })); };
  const recommendation = useMemo(() => catalog && recommendPlan(catalog, input), [catalog, input]);

  if (session!.workspaces.length) return <Navigate to="/app" replace />;
  const [title, intro] = HEADINGS[step]!;
  const plan = catalog?.plans.find(p => p.id === (input.planId || recommendation?.plan.id));
  const included = catalog && plan ? input.featureIds.filter(id => isEntitled(catalog.planFeatures, plan.id, id)) : [];
  const nameOf = (id: string) => catalog?.features.find(f => f.id === id)?.name ?? id;

  async function next(e: FormEvent) {
    e.preventDefault();
    if (step < 7) return go(step + 1);
    setBusy(true); setError('');
    try { await api('/workspaces', { ...input, planId: plan!.id, featureIds: included }); }
    catch (err) {
      // 409: an earlier submit already created the business, so carry on to it. 401: signed out, and the refresh below leads to login.
      if (![401, 409].includes((err as { status?: number }).status ?? 0)) { setError((err as Error).message); setBusy(false); return; }
    }
    await refresh();
    setBusy(false);
  }

  return <SetupLayout step={step}>
    <div className="flex items-center justify-between gap-4 text-sm text-slate-600"><span>Signed in as {session!.user!.displayName}</span><SignOutButton className="link" /></div>
    <h1 ref={heading} tabIndex={-1} className="mt-6 text-3xl font-bold outline-none">{title}</h1>
    <p className="mt-2 text-slate-600">{intro}</p>
    {(error || catalogError || sessionError) && <p role="alert" className="notice-error mt-5">{error || catalogError || sessionError}</p>}
    {!catalog ? !catalogError && <p role="status" className="mt-6">Loading…</p> : <form onSubmit={e => void next(e)} className="mt-6">
      {step === 2 && <TradeStep catalog={catalog} input={input} set={set} />}
      {step === 3 && <div className="grid max-w-xl gap-5">
        <div><label className="label" htmlFor="business">Business name</label><input id="business" className="field" required maxLength={120} pattern=".*\S.*" title="Enter your business name" value={input.name} onChange={e => set({ name: e.target.value })} /></div>
        <div><label className="label" htmlFor="area">Service area <span className="font-normal text-slate-600">(optional)</span></label><input id="area" className="field" maxLength={200} placeholder="City or region" value={input.serviceArea} onChange={e => set({ serviceArea: e.target.value })} /></div>
        <div className="grid gap-5 sm:grid-cols-2">
          <div><label className="label" htmlFor="zone">Time zone</label><select id="zone" className="field" value={input.timezone} onChange={e => set({ timezone: e.target.value })}>{ZONES.map(z => <option key={z}>{z}</option>)}</select></div>
          <div><label className="label" htmlFor="currency">Currency you bill customers in</label><select id="currency" className="field" value={input.currency} onChange={e => set({ currency: e.target.value as 'CAD' | 'USD' })}><option value="CAD">Canadian dollar (CAD)</option><option value="USD">US dollar (USD)</option></select></div>
        </div>
      </div>}
      {step === 4 && <div className="grid max-w-xl gap-5 sm:grid-cols-2">
        <NumberField id="team" label="People who need access" hint="Include yourself." min={1} max={10_000} value={input.teamSize} onChange={teamSize => set({ teamSize, planId: '' })} />
        <NumberField id="jobs" label="Jobs in a typical month" hint="A rough guess is fine." min={0} max={100_000} value={input.monthlyJobs} onChange={monthlyJobs => set({ monthlyJobs, planId: '' })} />
      </div>}
      {step === 5 && <FeatureStep catalog={catalog} input={input} set={set} />}
      {step === 6 && <PlanStep catalog={catalog} input={input} selected={plan?.id} recommendation={recommendation} set={set} />}
      {step === 7 && plan && <>
        <dl className="card divide-y divide-slate-200 px-5">{([
          ['Business', input.name], ['Industry', catalog.trades.find(t => t.id === input.tradeId)?.name], ['Service area', input.serviceArea || 'Not set'],
          ['Time zone', input.timezone], ['Customer currency', input.currency], ['Team size', input.teamSize],
          ['Plan', `${plan.name}, ${priceLabel(plan.monthly_price_cents)}${plan.monthly_price_cents === null ? '' : ' USD a month'}`], ['Features', included.map(nameOf).join(', ') || 'None selected'],
        ] as const).map(([k, v]) => <div key={k} className="grid gap-1 py-3 sm:grid-cols-[10rem_1fr]"><dt className="text-sm text-slate-600">{k}</dt><dd className="min-w-0 font-medium break-words">{v}</dd></div>)}</dl>
        {included.length < input.featureIds.length && <p className="notice mt-4">{plan.name} doesn’t include {input.featureIds.filter(id => !included.includes(id)).map(nameOf).join(' or ')}. Go back to choose a different plan if you need it.</p>}
        <p className="notice mt-4">No payment is taken. Your plan is saved as a demo selection until billing launches.</p>
      </>}
      <div className="mt-8 flex gap-3">
        {step > 2 && <button type="button" className="btn-secondary" disabled={busy} onClick={() => go(step - 1)}>Back</button>}
        <button className="btn" disabled={busy || (step === 6 && !plan)}>{busy ? 'Creating…' : step === 7 ? 'Create workspace' : 'Continue'}</button>
      </div>
    </form>}
  </SetupLayout>;
}

type StepProps = { catalog: Catalog; input: OnboardingInput; set: (patch: Partial<OnboardingInput>) => void };

/** Included on every plan, so pre-selecting it can never force an upgrade. */
const onEveryPlan = (catalog: Catalog, featureId: string) => catalog.plans.every(p => isEntitled(catalog.planFeatures, p.id, featureId));

function TradeStep({ catalog, input, set }: StepProps) {
  const choose = (tradeId: string) => set({ tradeId, planId: '', featureIds: catalog.tradeFeatures.filter(t => t.trade_id === tradeId && t.default_visible && onEveryPlan(catalog, t.feature_id)).map(t => t.feature_id) });
  return <fieldset><legend className="sr-only">Industry</legend><div className="grid grid-cols-2 gap-3 sm:grid-cols-3">{catalog.trades.map(t => {
    const Icon = TRADE_ICONS[t.id];
    return <label key={t.id} className="choice items-center p-5 text-center"><input type="radio" name="trade" required className="sr-only" checked={input.tradeId === t.id} onChange={() => choose(t.id)} />{Icon && <Icon className="text-emerald-brand" aria-hidden />}<span className="font-semibold">{t.name}</span></label>;
  })}</div></fieldset>;
}

function NumberField({ id, label, hint, min, max, value, onChange }: { id: string; label: string; hint: string; min: number; max: number; value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value)); // lets the box be empty while typing
  return <div><label className="label" htmlFor={id}>{label}</label><input id={id} type="number" inputMode="numeric" className="field" required min={min} max={max} step={1} aria-describedby={`${id}-hint`} value={text}
    onChange={e => { setText(e.target.value); if (e.target.validity.valid) onChange(e.target.valueAsNumber); }} /><p id={`${id}-hint`} className="mt-1 text-sm text-slate-600">{hint}</p></div>;
}

function FeatureStep({ catalog, input, set }: StepProps) {
  const trade = catalog.trades.find(t => t.id === input.tradeId);
  const rows = catalog.tradeFeatures.filter(t => t.trade_id === input.tradeId).sort((a, b) => b.default_visible - a.default_visible);
  const toggle = (id: string) => set({ planId: '', featureIds: input.featureIds.includes(id) ? input.featureIds.filter(f => f !== id) : [...input.featureIds, id] });
  return <fieldset><legend className="sr-only">Features</legend><div className="grid gap-3">{rows.map(({ feature_id: id, default_visible }) => {
    const rate = catalog.rates.find(r => r.feature_id === id);
    const reason = default_visible ? TRADE_REASONS[input.tradeId]?.[id] : undefined;
    const minimum = catalog.plans.find(p => isEntitled(catalog.planFeatures, p.id, id));
    return <label key={id} className="choice flex-row items-start gap-4 p-4">
      <input type="checkbox" className="mt-1 size-5 shrink-0 accent-emerald-brand" checked={input.featureIds.includes(id)} onChange={() => toggle(id)} />
      <span className="min-w-0"><span className="flex flex-wrap items-center gap-2"><span className="font-semibold">{catalog.features.find(f => f.id === id)?.name}</span>
        {!!default_visible && <span className="tag bg-emerald-brand/15">Suggested for {trade?.name}</span>}
        {!onEveryPlan(catalog, id) && <span className="tag border border-slate-300 bg-white">{minimum?.name} and above</span>}</span>
        <span className="mt-1 block text-sm">{reason ?? FEATURE_TEXT[id]}</span>
        {rate && <span className="mt-1 block text-sm text-slate-600">{rate.credits_per_unit} {rate.credits_per_unit === 1 ? 'credit' : 'credits'} per {rate.unit}</span>}</span>
    </label>;
  })}</div><p className="mt-4 text-sm text-slate-600">These AI tools are still being built. Your choices are saved for when they launch.</p></fieldset>;
}

function PlanStep({ catalog, input, selected, recommendation, set }: StepProps & { selected?: string; recommendation: ReturnType<typeof recommendPlan> }) {
  return <fieldset><legend className="sr-only">Subscription plan</legend>
    {recommendation && <div className="notice"><p className="font-semibold">We suggest {recommendation.plan.name}</p><ul className="mt-1 list-disc pl-5">{recommendation.reasons.map(r => <li key={r}>{r}</li>)}</ul>
      {recommendation.estimatedCredits > 0 && <p className="mt-2 text-slate-600">The estimate assumes one AI action per job for each per-action feature. Per-minute features aren’t counted.</p>}</div>}
    <div className="mt-4 grid gap-3 sm:grid-cols-2">{catalog.plans.map(p => {
      const fits = fitsTeam(p, input.teamSize);
      const missing = input.featureIds.filter(id => !isEntitled(catalog.planFeatures, p.id, id)).map(id => catalog.features.find(f => f.id === id)?.name);
      return <label key={p.id} className="choice p-5">
        <input type="radio" name="plan" className="sr-only" disabled={!fits} checked={selected === p.id} onChange={() => set({ planId: p.id })} />
        <span className="flex flex-wrap items-center gap-2"><span className="text-lg font-semibold">{p.name}</span>{recommendation?.plan.id === p.id && <span className="tag bg-emerald-brand/15">Suggested</span>}</span>
        <span className="mt-1 text-2xl font-bold">{priceLabel(p.monthly_price_cents)}{p.monthly_price_cents !== null && <span className="text-sm font-normal text-slate-600"> / month</span>}</span>
        <span className="mt-2 text-sm">{p.seat_limit === null ? 'Custom number of users' : `Up to ${p.seat_limit} users`}</span>
        <span className="text-sm">{p.base_ai_credits === null ? 'Custom AI credits' : `${p.base_ai_credits.toLocaleString()} AI credits a month`}</span>
        <span className="mt-2 text-sm">Includes {catalog.features.flatMap(f => isEntitled(catalog.planFeatures, p.id, f.id) ? [f.name] : f.id === 'inbox' ? ['Manual inbox'] : []).join(', ')}</span>
        {!fits ? <span className="mt-2 text-sm font-medium text-red-800">Too small for a team of {input.teamSize}</span> : missing.length > 0 && <span className="mt-2 text-sm font-medium text-amber-800">Doesn’t include {missing.join(' or ')}</span>}
      </label>;
    })}</div></fieldset>;
}
