import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { Check, Phone, PhoneCall, PhoneOff, Plus, SkipForward, Trash2 } from 'lucide-react';
import { CALL_STEPS, coverageAt, WEEKDAYS, type CallRecord, type CallResult, type CallScenario, type CallStep, type Coverage, type CoverageNow, type CoverageWindow, type ReceptionistInfo, type ReceptionistSettings, type RequestRow } from '@tradegrid/shared';
import { useBusiness } from './business';
import { fieldError } from './Customers';
import { dayAndTime, plural } from './format';
import { FeaturePage, RequestActions, RequestFacts, RequestQueue, timeLabel, useFeature } from './Requests';
import { api, useAction, useApi } from './session';
import { FeatureRow } from './Settings';
import { EmptyState, FormError, Loaded, Panel, Segments, TextArea, TextField, toast } from './ui';

const TABS = [['call', 'Try a call'], ['queue', 'Requests'], ['calls', 'Past calls'], ['settings', 'Settings']] as const;
export default function Receptionist() {
  const { path, owner } = useBusiness();
  const state = useApi<ReceptionistInfo>(path('/receptionist'));
  const [params, setParams] = useSearchParams();
  const { on } = useFeature('receptionist');
  const tab = TABS.find(([id]) => id === params.get('tab'))?.[0] ?? 'call';
  return <FeaturePage id="receptionist" title="AI Receptionist" intro="Answers when you can’t, and writes down what the caller needs." simulation={state.data?.simulation} demo="No phone rings and no number is connected. Callers are fictional, and the conversation follows your own settings and calendar.">
    <Loaded state={state} what="the receptionist">{data => <><div className="mb-5"><Segments label="Receptionist sections" value={tab} options={TABS} onChange={t => setParams({ tab: t }, { replace: true })} /></div>
      {tab === 'settings' ? <ReceptionistForm info={data} onSaved={state.reload} /> : tab === 'queue' ? <RequestQueue /> : tab === 'calls' ? <PastCalls calls={data.calls} />
        : !on || !data.simulation ? <p className="text-sm text-slate-600">You can set up the receptionist under Settings first.</p> : owner ? <TryCall info={data} onDone={state.reload} /> : <p className="text-sm text-slate-600">Only the owner can start a simulated call. Requests from calls are under Requests.</p>}</>}</Loaded>
  </FeaturePage>;
}

function TryCall({ info, onDone }: { info: ReceptionistInfo; onDone: () => void }) {
  const { path, info: { workspace } } = useBusiness();
  const { rate } = useFeature('receptionist');
  const [picked, setPicked] = useState<CallScenario>(info.scenarios[0]!);
  const [time, setTime] = useState(picked.time);
  const [problem, setProblem] = useState(picked.problem);
  const [result, setResult] = useState<CallResult | null>(null);
  const [callId, setCallId] = useState(() => crypto.randomUUID());
  const { busy, error, run } = useAction();
  const pick = (s: CallScenario) => { setPicked(s); setTime(s.time); setProblem(s.problem); };
  const start = (e: FormEvent) => { e.preventDefault(); void run(async () => { setResult(await api<CallResult>(path('/receptionist/calls'), { callId, scenarioId: picked.id, time, problem })); onDone(); }); };
  const again = () => { setResult(null); setCallId(crypto.randomUUID()); };
  if (result?.answered) return <CallPlayer key={result.call.id} call={result.call} request={result.request} rate={rate} onAgain={again} />;
  if (result) return <div className="card"><EmptyState icon={PhoneOff} title="The receptionist would not answer this call" action={<><button type="button" className="button" onClick={again}>Try another call</button><Link className="button-quiet" to="?tab=settings">Change when it answers</Link></>}>{result.reason.mode === 'window' ? `Your “${result.reason.window}” window says not to answer at ${timeLabel(time)}.` : result.reason.mode === 'working' ? `You are open at ${timeLabel(time)}, and sleep mode only answers while you are closed.` : `You are closed at ${timeLabel(time)}, and working mode only answers during business hours.`} The phone would keep ringing for you.</EmptyState></div>;
  return <form noValidate onSubmit={start} className="grid items-start gap-5 lg:grid-cols-[1fr_22rem]">
    <fieldset className="space-y-3"><legend className="mb-3 font-semibold">Who is calling {workspace.name}?</legend>{info.scenarios.map(s => <label key={s.id} className="choice p-4"><input type="radio" name="scenario" className="sr-only" checked={picked.id === s.id} onChange={() => pick(s)} /><span className="flex items-baseline justify-between gap-4"><span className="font-semibold">{s.title}</span><span className="shrink-0 text-sm tabular-nums">{timeLabel(s.time)}</span></span><span className="text-sm text-slate-600">{s.note}</span></label>)}</fieldset>
    <div className="card space-y-4 p-5"><TextField label="Time of the call" type="time" value={time} error={fieldError(error, 'time')} onChange={e => setTime(e.target.value)} /><TextArea label="What the caller says" hint="Change it to see what the receptionist makes of it." maxLength={400} rows={4} value={problem} error={fieldError(error, 'problem')} onChange={e => setProblem(e.target.value)} />
      {error && !error.field && <FormError error={error} />}<button className="button w-full" disabled={busy}><PhoneCall size={18} aria-hidden />{busy ? 'Connecting…' : 'Start simulated call'}</button></div>
  </form>;
}

const clockText = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
const modeText = (m: CoverageNow) => (m.mode === 'window' ? m.window : m.mode === 'sleep' ? 'Sleep mode' : 'Working mode');
/** Plays the saved conversation. What was understood fills in next to it at the moment it was said. */
function CallPlayer({ call, request, rate, onAgain }: { call: CallRecord; request: RequestRow; rate: number; onAgain?: () => void }) {
  const { path } = useBusiness();
  const [shown, setShown] = useState(() => (!onAgain || matchMedia('(prefers-reduced-motion: reduce)').matches ? call.turns.length : 1));
  const [now, setNow] = useState(request);
  const list = useRef<HTMLOListElement>(null);
  const over = shown >= call.turns.length;
  useEffect(() => {
    if (over) return;
    const turn = call.turns[shown - 1]!;
    const timer = setTimeout(() => setShown(n => n + 1), turn.who === 'check' ? 900 : Math.min(2600, 700 + turn.text.length * 14));
    return () => clearTimeout(timer);
  }, [shown, over]);
  useEffect(() => { list.current!.scrollTo({ top: list.current!.scrollHeight }); }, [shown]);
  const turn = call.turns[shown - 1]!;
  const at = CALL_STEPS.findIndex(([id]) => id === turn.step);
  // A fact counts once the next part of the call has begun.
  const known = (step: CallStep) => over || CALL_STEPS.findIndex(([id]) => id === step) < at;
  const refresh = async () => setNow(await api<RequestRow>(path(`/requests/${request.id}`)));
  return <div className="grid items-start gap-5 xl:grid-cols-[1fr_24rem]">
    <section aria-label="Simulated call" className="min-w-0 overflow-hidden rounded-xl bg-midnight text-white">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-white/15 px-5 py-4"><div className="flex items-center gap-3"><span className={`grid size-10 place-items-center rounded-full ${over ? 'bg-white/15' : 'bg-emerald-brand'}`}><Phone size={18} aria-hidden /></span><div><p className="font-semibold">{over ? 'Call ended' : 'On the call'}</p><p className="text-sm text-slate-300">{timeLabel(call.time)}, {modeText(call.mode)}</p></div></div>
        <div className="flex items-center gap-4"><span className="rounded border border-white/40 px-2 py-0.5 text-xs font-semibold">Simulation</span><span className="text-xl font-semibold tabular-nums" aria-label="Call length">{clockText(over ? call.seconds : turn.at)}</span></div></div>
      <div className="px-5 pt-4 pb-3"><div aria-hidden className="flex gap-1">{CALL_STEPS.map(([id], i) => <span key={id} className={`h-1.5 flex-1 rounded-full ${i < at || over ? 'bg-emerald-brand' : i === at ? 'bg-white' : 'bg-white/20'}`} />)}</div><p className="mt-2 text-sm text-slate-300">{over ? 'All 8 steps done' : `Step ${at + 1} of 8: ${CALL_STEPS[at]![1]}`}</p></div>
      <ol ref={list} tabIndex={0} aria-label="Conversation" className="max-h-[32rem] space-y-3 overflow-y-auto border-t border-white/15 px-5 py-4 text-sm">{call.turns.slice(0, shown).map((t, i) => (t.who === 'check' ? <li key={i} className="flex items-start gap-2 pl-14 text-slate-300"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-emerald-brand" /><span>{t.text}</span></li>
        : <li key={i} className="flex gap-3"><span className="w-11 shrink-0 pt-2.5 text-right text-xs text-slate-400 tabular-nums">{clockText(t.at)}</span><div className={`max-w-prose rounded-lg px-3.5 py-2.5 ${t.who === 'receptionist' ? 'bg-white/10' : 'bg-white text-midnight'}`}><p className={`text-xs font-semibold ${t.who === 'receptionist' ? 'text-slate-300' : 'text-slate-600'}`}>{t.who === 'receptionist' ? 'Receptionist' : 'Caller'}</p><p className="mt-0.5">{t.text}</p></div></li>))}</ol>
      {!over && <div className="border-t border-white/15 px-5 py-3"><button type="button" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-white/10" onClick={() => setShown(call.turns.length)}><SkipForward size={16} aria-hidden />Skip to the end</button></div>}
    </section>
    <div className="min-w-0 space-y-5"><Panel title={over ? 'Request for you' : 'Writing the request…'}><RequestFacts d={now.details} known={known} />{over && <div className="mt-4"><RequestActions r={now} onDone={() => void refresh()} /></div>}</Panel>
      {over && <Panel title="Call summary"><p className="text-sm">{call.summary}</p><p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">0 credits used. A real call this long would use {plural(Math.ceil(call.seconds / 60) * rate, 'credit')}, at {rate} a minute.</p>{onAgain && <button type="button" className="button-quiet mt-4" onClick={onAgain}>Try another call</button>}</Panel>}</div>
  </div>;
}
function PastCalls({ calls }: { calls: CallRecord[] }) {
  const { timezone, path } = useBusiness();
  const { rate } = useFeature('receptionist');
  const [open, setOpen] = useState<{ call: CallRecord; request: RequestRow } | null>(null);
  const { busy, error, run } = useAction();
  if (open) return <><button type="button" className="button-quiet mb-4" onClick={() => setOpen(null)}>Back to past calls</button><CallPlayer {...open} rate={rate} /></>;
  return <Panel title="Past calls" flush>{calls.length ? <ul className="divide-y divide-slate-100 border-t border-slate-100">{calls.map(c => <li key={c.id} className="flex flex-wrap items-start justify-between gap-3 px-5 py-4 text-sm"><div className="min-w-0 max-w-prose"><p className="font-semibold">{c.title}</p><p className="mt-0.5 text-slate-600">{dayAndTime(c.created_at, timezone)}, {clockText(c.seconds)} long, simulated</p><p className="mt-1">{c.summary}</p></div><button type="button" className="button-quiet" disabled={busy} onClick={() => void run(async () => setOpen({ call: c, request: await api<RequestRow>(path(`/requests/${c.request_id}`)) }))}>Read the call</button></li>)}</ul> : <EmptyState icon={Phone} title="No calls yet">Simulated calls are kept here with their summary.</EmptyState>}{error && <div className="p-5"><FormError error={error} /></div>}</Panel>;
}

const COVER: [Coverage, string, string][] = [['working', 'Working mode', 'Answers calls you miss during business hours. After hours, your phone just rings.'], ['sleep', 'Sleep mode', 'Answers every call while you are closed, such as nights and weekends.'], ['continuous', 'Continuous coverage', 'Working mode and sleep mode together, all day and night.']];
const HALVES = Array.from({ length: 48 }, (_, i) => `${String(Math.floor(i / 2)).padStart(2, '0')}:${i % 2 ? '30' : '00'}`);
/** The week as it will really be covered, from the same rule the server uses. */
function WeekMap({ s }: { s: Pick<ReceptionistSettings, 'hours' | 'coverage' | 'windows'> }) {
  return <figure><figcaption className="label">When it answers</figcaption><div className="mt-2 space-y-1.5">{WEEKDAYS.map((name, d) => { const cells = HALVES.map(t => coverageAt(s, d, t).answers); const hours = cells.filter(Boolean).length / 2; return <div key={name} className="flex items-center gap-3 text-xs"><span className="w-8 shrink-0 font-medium">{name.slice(0, 3)}</span><div role="img" aria-label={`${name}: answers ${plural(hours, 'hour')}`} className="flex h-5 flex-1 overflow-hidden rounded bg-slate-200">{cells.map((yes, i) => <span key={i} className={`flex-1 ${yes ? 'bg-emerald-brand' : ''}`} />)}</div><span className="w-8 shrink-0 text-right tabular-nums">{hours}h</span></div>; })}<div aria-hidden className="flex justify-between pr-11 pl-11 text-xs text-slate-600"><span>12 a.m.</span><span>noon</span><span>12 a.m.</span></div></div></figure>;
}
const lines = (text: string) => text.split('\n').map(l => l.trim()).filter(Boolean);
const Tick = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (v: boolean) => void }) => <label className="flex min-h-10 cursor-pointer items-center gap-3 text-sm font-medium"><input type="checkbox" className="size-4 accent-emerald-brand" checked={checked} onChange={e => onChange(e.target.checked)} />{label}</label>;
function ReceptionistForm({ info, onSaved }: { info: ReceptionistInfo; onSaved: () => void }) {
  const { owner, path, info: { features, subscription } } = useBusiness();
  const [s, setSettings] = useState(info.settings);
  const [services, setServices] = useState(s.services.join('\n'));
  const [areas, setAreas] = useState(s.areas.join('\n'));
  const { busy, error, run } = useAction();
  const set = (change: Partial<ReceptionistSettings>) => setSettings(old => ({ ...old, ...change }));
  const setDay = (d: number, hours: ReceptionistSettings['hours'][number]) => set({ hours: s.hours.map((h, i) => (i === d ? hours : h)) });
  const setWindow = (n: number, change: Partial<CoverageWindow>) => set({ windows: s.windows.map((w, i) => (i === n ? { ...w, ...change } : w)) });
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(path('/receptionist'), { ...s, services: lines(services), areas: lines(areas) }, 'PUT'); toast('Receptionist settings saved'); onSaved(); }); };
  const shownError = error && !['greeting', 'urgent.phone', 'appointments.minutes', 'appointments.noticeHours'].includes(error.field ?? '') ? error : null;
  return <form noValidate onSubmit={submit}><div className="card mb-5"><ul><FeatureRow f={features.find(f => f.id === 'receptionist')!} plan={subscription.plan_name} /></ul></div>
    <fieldset disabled={!owner || busy} className="space-y-5">
      <Panel title="Hours and coverage"><div className="grid items-start gap-6 xl:grid-cols-2"><div className="space-y-6">
        <fieldset><legend className="label">Coverage</legend><div className="mt-2 space-y-2">{COVER.map(([id, name, text]) => <label key={id} className="choice p-3"><input type="radio" name="coverage" className="sr-only" checked={s.coverage === id} onChange={() => set({ coverage: id })} /><span className="text-sm font-semibold">{name}</span><span className="text-sm text-slate-600">{text}</span></label>)}</div></fieldset>
        <WeekMap s={s} /></div>
        <div className="space-y-6"><fieldset><legend className="label">Business hours</legend><ul className="mt-2 space-y-2">{WEEKDAYS.map((name, d) => { const h = s.hours[d]; return <li key={name} className="flex min-h-10 flex-wrap items-center gap-x-3 gap-y-1 text-sm"><label className="flex w-32 cursor-pointer items-center gap-3 font-medium"><input type="checkbox" className="size-4 accent-emerald-brand" checked={!!h} onChange={e => setDay(d, e.target.checked ? { from: '08:00', to: '17:00' } : null)} />{name}</label>{h ? <span className="flex items-center gap-2"><input type="time" aria-label={`${name} opens`} className="input w-32 sm:w-36" value={h.from} onChange={e => setDay(d, { ...h, from: e.target.value })} />to<input type="time" aria-label={`${name} closes`} className="input w-32 sm:w-36" value={h.to} onChange={e => setDay(d, { ...h, to: e.target.value })} /></span> : <span className="text-slate-600">Closed</span>}</li>; })}</ul></fieldset>
          <fieldset><legend className="label">Special times</legend><p className="mt-1 text-sm text-slate-600">A special time wins over the coverage above. It can run past midnight.</p><ul className="mt-2 space-y-3">{s.windows.map((w, n) => <li key={n} className="space-y-3 rounded-lg border border-slate-200 p-3"><div className="flex items-end gap-2"><div className="flex-1"><TextField label="Name" maxLength={60} placeholder="Lunch break" value={w.name} error={fieldError(error, `windows.${n}.name`)} onChange={e => setWindow(n, { name: e.target.value })} /></div><button type="button" className="icon-button" aria-label={`Remove ${w.name || 'special time'}`} onClick={() => set({ windows: s.windows.filter((_, i) => i !== n) })}><Trash2 size={16} aria-hidden /></button></div>
            <div className="flex flex-wrap gap-1.5">{WEEKDAYS.map((day, d) => <label key={day} className="grid h-9 w-11 cursor-pointer place-items-center rounded-md border border-slate-300 text-sm has-checked:border-midnight has-checked:bg-midnight has-checked:text-white has-focus-visible:outline-3 has-focus-visible:outline-emerald-brand"><input type="checkbox" aria-label={day} className="sr-only" checked={w.days.includes(d)} onChange={e => setWindow(n, { days: e.target.checked ? [...w.days, d] : w.days.filter(x => x !== d) })} />{day.slice(0, 3)}</label>)}</div>
            <div className="flex flex-wrap items-center gap-2 text-sm"><input type="time" aria-label="Starts" className="input w-32 sm:w-36" value={w.from} onChange={e => setWindow(n, { from: e.target.value })} />to<input type="time" aria-label="Ends" className="input w-32 sm:w-36" value={w.to} onChange={e => setWindow(n, { to: e.target.value })} /></div><Segments label="What happens then" value={w.answer ? 'yes' : 'no'} options={[['yes', 'Answer'], ['no', 'Do not answer']] as const} onChange={v => setWindow(n, { answer: v === 'yes' })} /></li>)}</ul>
            {s.windows.length < 10 && <button type="button" className="button-quiet mt-3" onClick={() => set({ windows: [...s.windows, { name: '', days: [0, 1, 2, 3, 4], from: '12:00', to: '13:00', answer: true }] })}><Plus size={16} aria-hidden />Add a special time</button>}</fieldset></div></div></Panel>
      <div className="grid items-start gap-5 xl:grid-cols-2"><Panel title="What it says and knows"><div className="space-y-4"><TextArea label="Greeting" hint="Callers are always told that they are speaking with an automated assistant." maxLength={400} value={s.greeting} error={fieldError(error, 'greeting')} onChange={e => set({ greeting: e.target.value })} /><TextArea label="Services you offer" hint="One on each line, at most 20. Other requests are marked, not refused." rows={5} value={services} onChange={e => setServices(e.target.value)} /><TextArea label="Service areas" optional hint="One town or city on each line." rows={3} value={areas} onChange={e => setAreas(e.target.value)} /></div></Panel>
        <div className="space-y-5"><Panel title="Appointments"><Tick label="Offer free times from my calendar" checked={s.appointments.offer} onChange={offer => set({ appointments: { ...s.appointments, offer } })} /><p className="text-sm text-slate-600">Callers hear possible times. Nothing is booked until you confirm.</p>{s.appointments.offer && <div className="mt-4 grid grid-cols-2 items-start gap-3"><TextField label="Visit length (minutes)" type="number" min={30} step={30} value={s.appointments.minutes || ''} error={fieldError(error, 'appointments.minutes')} onChange={e => set({ appointments: { ...s.appointments, minutes: Number(e.target.value) } })} /><TextField label="Notice you need (hours)" type="number" min={0} value={s.appointments.noticeHours} error={fieldError(error, 'appointments.noticeHours')} onChange={e => set({ appointments: { ...s.appointments, noticeHours: Number(e.target.value) } })} /></div>}</Panel>
          <Panel title="Urgent calls"><Tick label="Alert me in TradeGrid" checked={s.urgent.alert} onChange={alert => set({ urgent: { ...s.urgent, alert } })} /><div className="mt-2"><TextField label="Phone to reach in an emergency" optional type="tel" maxLength={40} hint="Kept for when a phone line is connected. Nobody is called today." value={s.urgent.phone} error={fieldError(error, 'urgent.phone')} onChange={e => set({ urgent: { ...s.urgent, phone: e.target.value } })} /></div><p className="mt-4 text-sm text-slate-600">If a caller describes gas, fire, electrical or structural danger, they are told to get to safety and call emergency services. This cannot be turned off.</p></Panel>
          <Panel title="Call summaries"><Segments label="Summary length" value={s.summary} options={[['short', 'One sentence'], ['full', 'Full summary']] as const} onChange={summary => set({ summary })} /></Panel></div></div>
      <FormError error={shownError} />{owner ? <button className="button">{busy ? 'Saving…' : 'Save settings'}</button> : <p className="text-sm text-slate-600">Only the owner can change these.</p>}
    </fieldset></form>;
}
