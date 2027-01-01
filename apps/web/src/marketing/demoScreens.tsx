import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, Check, MapPin } from 'lucide-react';
import { TRADE_GUIDE } from '@tradegrid/shared';
import { Scene } from '../scenes';
import { TRADE_ICONS } from '../trades';
import { DemoTag, StatusTag } from '../ui';
import { priceLabel, useCatalog } from '../useCatalog';
import { TODAY, type DemoJob } from './demoData';
import { StageTag, type Stage } from './parts';
import { Box, PROFILES } from './screens';
import { INDUSTRIES } from './tradeData';

/* Screens only the demo uses. Everything happens in the page's memory: no camera, microphone, call or upload. */
const pad = '@container text-sm';
const inner = 'space-y-4 p-4 @2xl:p-5';
const choice = 'min-h-11 cursor-pointer rounded-md border border-slate-300 bg-white px-3 text-left font-semibold aria-pressed:border-midnight aria-pressed:bg-midnight aria-pressed:text-white';

export const WelcomeScreen = () => <div className="p-6 sm:p-10"><h2 className="display max-w-2xl text-4xl sm:text-5xl">Your entire business. Connected.</h2><p className="mt-5 max-w-xl text-lg text-slate-700">TradeGrid is for small trade companies: plumbing, electrical, HVAC, roofing, construction and landscaping. The public website explains it in 21 pages, and each page says what works, what is simulated and what is planned.</p><p className="mt-6"><Link className="link" to="/">Open the homepage</Link></p></div>;
export const PillarsScreen = () => <div className="p-6 sm:p-10"><h2 className="text-2xl font-bold">One platform, three parts</h2><dl className="mt-4">{([['Manage', 'Jobs, customers, the calendar, the team, photos, invoices and costs.', 'works'], ['Connect', 'A network where trades refer work to each other and share bigger jobs.', 'simulated'], ['Grow', 'A marketplace where customers find a business, and simple figures about what it brings in.', 'simulated']] as [string, string, Stage][]).map(([word, text, stage]) => <div key={word} className="grid items-center gap-x-8 gap-y-2 border-t border-slate-300 py-6 sm:grid-cols-[13rem_1fr_auto]"><dt className="display text-5xl">{word}</dt><dd className="text-slate-700">{text}</dd><dd><StageTag stage={stage} /></dd></div>)}</dl><p className="text-slate-700">AI helps across all three. Today it follows prepared scripts.</p></div>;

export function OnboardingScreen() {
  const [id, setId] = useState('plumbing');
  const trade = INDUSTRIES.find(i => i.id === id)!;
  return <div className={pad}><div className={inner}><h2 className="text-xl font-bold">What’s your trade?</h2><div role="group" aria-label="Trade" className="grid grid-cols-2 gap-2 @2xl:grid-cols-3">{Object.entries(TRADE_GUIDE).map(([t, { name }]) => { const Icon = TRADE_ICONS[t]!; return <button key={t} type="button" aria-pressed={id === t} className={`${choice} flex items-center gap-2.5`} onClick={() => setId(t)}><Icon size={18} aria-hidden className="shrink-0" />{name}</button>; })}</div>
    <div className="grid gap-4 @2xl:grid-cols-2" aria-live="polite"><Box title={`Services for ${trade.name}`}><ul>{TRADE_GUIDE[id]!.services.map(s => <li key={s} className="border-t border-slate-100 px-4 py-2.5">{s}</li>)}</ul></Box><Box title="Suggested first"><ul>{trade.ai.map(a => <li key={a.id} className="border-t border-slate-100 px-4 py-2.5"><span className="flex flex-wrap items-center gap-2 font-semibold">{a.name}<StageTag stage={a.stage} /></span><span className="text-slate-600">{a.text}</span></li>)}</ul></Box></div></div></div>;
}

export function CameraDemo({ jobs, taken, onTake, onSee }: { jobs: DemoJob[]; taken: number; onTake: (job: DemoJob, stage: string) => void; onSee: () => void }) {
  const today = jobs.filter(j => j.day === TODAY);
  const [jobId, setJobId] = useState(today[0]!.id);
  const [stage, setStage] = useState('Before');
  const job = today.find(j => j.id === jobId)!;
  return <div className={pad}><div className="grid @2xl:grid-cols-2"><div className="relative min-h-64 bg-black"><div className="absolute inset-0"><Scene id="sink" fill /></div><p className="absolute inset-x-3 top-3 rounded-md bg-midnight px-3 py-2 text-white">A drawing stands in for the camera picture.</p></div>
    <div className={inner}><h2 className="text-xl font-bold">TradeGrid Camera</h2><fieldset><legend className="mb-2 font-semibold">Which job is this?</legend><div className="grid gap-2">{today.map(j => <button key={j.id} type="button" aria-pressed={jobId === j.id} className={`${choice} py-2`} onClick={() => setJobId(j.id)}>{j.title}<span className="block font-normal">{j.customer}, {j.time}</span></button>)}</div></fieldset>
      <div role="group" aria-label="Stage" className="flex flex-wrap gap-2">{['Before', 'Progress', 'After', 'Issue'].map(s => <button key={s} type="button" aria-pressed={stage === s} className={choice} onClick={() => setStage(s)}>{s}</button>)}</div>
      <div className="flex flex-wrap gap-2"><button type="button" className="button" onClick={() => onTake(job, stage)}><Camera size={17} aria-hidden />Take photo</button>{taken > 0 && <button type="button" className="button-quiet" onClick={onSee}>See company photos</button>}</div>
      <p role="status" className="font-semibold">{taken > 0 ? `${taken} ${taken === 1 ? 'photo' : 'photos'} filed under the right job.` : ''}</p></div></div></div>;
}

/** What the employee sees: their own jobs, and no money anywhere. */
export function WorkerScreen({ jobs, onStatus, onPhoto }: { jobs: DemoJob[]; onStatus: (job: DemoJob, status: DemoJob['status']) => void; onPhoto: () => void }) {
  const mine = jobs.filter(j => j.who === 'Alex Fielder' && j.day === TODAY);
  return <div className={pad}><div className={`${inner} mx-auto max-w-md`}><div><h2 className="text-xl font-bold">Alex’s day</h2><p className="text-slate-600">Tuesday, January 12. Alex is an employee.</p></div>{mine.map(j => <article key={j.id} className="card p-4"><StatusTag status={j.status} /><h3 className="mt-2 text-base font-semibold">{j.title}</h3><p className="text-slate-600">{j.time}, {j.customer}</p><p className="mt-1 flex gap-1.5 text-slate-600"><MapPin size={15} aria-hidden className="mt-0.5 shrink-0" />{j.address}</p><ul className="mt-3 list-disc pl-5">{j.notes.map(n => <li key={n}>{n}</li>)}</ul>
    <div className="mt-4 flex flex-wrap gap-2">{j.status !== 'completed' && <button type="button" className="button" onClick={() => onStatus(j, j.status === 'scheduled' ? 'in_progress' : 'completed')}><Check size={16} aria-hidden />{j.status === 'scheduled' ? 'Start job' : 'Mark completed'}</button>}<button type="button" className="button-quiet" onClick={onPhoto}><Camera size={16} aria-hidden />Take photo</button></div></article>)}<p className="text-slate-600">No prices, invoices or company figures appear here. The server never sends them to an employee.</p></div></div>;
}

const SEEN: [number, number, string][] = [[.55, .68, 'Water is dripping from the bend'], [.48, .88, 'Water has pooled in the cabinet']];
export function VisionScreen() {
  const [step, setStep] = useState(0);
  return <div className={pad}><div className="grid @2xl:grid-cols-2"><Scene id="sink" marks={SEEN.slice(0, step).map(([x, y, text]) => ({ x, y, text, unsure: false }))} /><div className={inner}><h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">Live Vision<DemoTag /></h2><p>The customer agreed to share the picture. Nothing is recorded.</p>
    <ol aria-live="polite" className="space-y-2">{SEEN.slice(0, step).map(([, , text], i) => <li key={text} className="card flex gap-3 p-3"><span className="font-bold">{i + 1}</span>{text}</li>)}</ol>
    {step < SEEN.length ? <button type="button" className="button" onClick={() => setStep(step + 1)}>{step ? 'Next observation' : 'Start looking'}</button> : <><p className="font-semibold">A suggestion for you: bring a drain bend and two washers.</p><p className="text-slate-700">This is not a diagnosis or a safety check. A person decides what it means.</p><button type="button" className="button-quiet" onClick={() => setStep(0)}>Look again</button></>}</div></div></div>;
}

export function NetworkDemo({ made, onCreate }: { made: boolean; onCreate: () => void }) {
  const [answer, setAnswer] = useState<'waiting' | 'accepted' | 'declined'>(made ? 'accepted' : 'waiting');
  return <div className={pad}><div className={inner}><div><h2 className="flex flex-wrap items-center gap-2 text-xl font-bold">Network<DemoTag /></h2><p className="mt-1 text-slate-600">Fictional businesses. No email or text message is sent.</p></div><div className="grid gap-4 @2xl:grid-cols-2"><section className="card self-start p-4" aria-live="polite"><h3 className="text-lg font-bold">A referral for you</h3><p className="mt-2"><strong>Placeholder Climate</strong> found a leaking pipe on a furnace visit in Old Mill. Their customer agreed to be passed on. You see no name or address here.</p>
    {answer === 'waiting' && <div className="mt-4 flex flex-wrap gap-2"><button type="button" className="button" onClick={() => setAnswer('accepted')}>Accept referral</button><button type="button" className="button-quiet" onClick={() => setAnswer('declined')}>Decline</button></div>}
    {answer === 'accepted' && <><p className="mt-3">Accepted. Ask Placeholder Climate how to reach their customer.</p><button type="button" className="button mt-3" onClick={onCreate}>{made ? 'See it on the calendar' : 'Create job from referral'}</button></>}
    {answer === 'declined' && <><p className="mt-3 text-slate-600">Declined.</p><button type="button" className="button-quiet mt-3" onClick={() => setAnswer('waiting')}>Answer again</button></>}</section>
    <Box title="Your connections"><ul>{PROFILES.map(([trade, name, text]) => { const Icon = TRADE_ICONS[trade]!; return <li key={name} className="flex items-start gap-3 border-t border-slate-100 px-4 py-3"><Icon size={20} aria-hidden className="mt-0.5 shrink-0" /><span><span className="block font-semibold">{name}</span><span className="block text-slate-600">{text}</span></span></li>; })}</ul></Box></div></div></div>;
}

/** Prices come from the catalog the app itself uses, so the demo cannot drift from it. */
export function PlansScreen() {
  const { catalog, error } = useCatalog();
  return <div className={pad}><div className={inner}><h2 className="text-xl font-bold">Plans</h2><p>Prices in US dollars a month. Billing is not switched on: nobody can buy or be charged.</p>{error ? <p role="alert">{error}</p> : !catalog ? <p role="status">Loading the plans…</p> : <ul className="card">{catalog.plans.map(p => <li key={p.id} className="grid grid-cols-2 gap-x-3 border-t border-slate-100 px-4 py-3 first:border-t-0 @2xl:grid-cols-4"><span className="text-base font-bold">{p.name}</span><span className="text-right text-base font-bold tabular-nums @2xl:text-left">{priceLabel(p.monthly_price_cents)}</span><span>{p.seat_limit ? `Up to ${p.seat_limit} users` : 'Custom users'}</span><span className="text-right @2xl:text-left">{p.base_ai_credits === null ? 'Custom AI credits' : `${p.base_ai_credits.toLocaleString('en-US')} AI credits`}</span></li>)}</ul>}<p><Link className="link" to="/pricing">See everything each plan includes</Link></p></div></div>;
}
