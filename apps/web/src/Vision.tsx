import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ArrowRight, Plus, Trash2, Video, VideoOff } from 'lucide-react';
import { type RequestRow, type VisionAnswer, type VisionInfo, type VisionOutcome, type VisionScene, type VisionSession } from '@tradegrid/shared';
import { useBusiness } from './business';
import { BlobImage, CameraStage } from './cameraStage';
import { fieldError } from './Customers';
import { dayAndTime, plural } from './format';
import { FeaturePage, RequestActions, RequestFacts, SafetyBanner, useFeature } from './Requests';
import { Scene } from './scenes';
import { api, useAction, useApi } from './session';
import { EmptyState, FormError, Loaded, Panel, TextArea, TextField, toast } from './ui';


type Setup = { scene: VisionScene | null; customer: string; phone: string; problem: string; started: number };
export default function Vision() {
  const { path, owner } = useBusiness();
  const state = useApi<VisionInfo>(path('/vision'));
  const { on } = useFeature('vision');
  const [session, setSession] = useState<Setup | null>(null);
  return <FeaturePage id="vision" title="Live Vision" intro="A customer shows the problem on video, and you see it before you drive." simulation={state.data?.simulation} demo="The scenes are drawings with observations prepared in advance. Nothing looks at a real picture, and no video is sent or recorded.">
    {state.data && session ? <Session setup={session} onLeave={() => { setSession(null); state.reload(); }} /> : <Loaded state={state} what="Live Vision">{({ simulation, scenes, sessions }) => <div className="space-y-5">{on && simulation && (owner ? <Prepare scenes={scenes} onStart={setSession} /> : <p className="text-sm text-slate-600">Only the owner can start a demonstration.</p>)}<Sessions sessions={sessions} /></div>}</Loaded>}
  </FeaturePage>;
}
function Prepare({ scenes, onStart }: { scenes: VisionScene[]; onStart: (s: Setup) => void }) {
  const [picked, setPicked] = useState<VisionScene | null>(scenes[0]!);
  const [d, setDraft] = useState(() => ({ customer: picked!.customer, phone: picked!.phone, problem: picked!.problem }));
  const [consent, setConsent] = useState(false);
  const pick = (s: VisionScene | null) => { setPicked(s); setDraft(s ? { customer: s.customer, phone: s.phone, problem: s.problem } : { customer: '', phone: '', problem: '' }); };
  const ready = consent && d.customer.trim() && d.problem.trim().length >= 5;
  return <form noValidate onSubmit={e => { e.preventDefault(); if (ready) onStart({ scene: picked, ...d, started: Date.now() }); }}><Panel title="Start a session"><div className="grid items-start gap-6 xl:grid-cols-[1fr_22rem]">
    <fieldset><legend className="label mb-2">What the customer shows</legend><div className="grid gap-3 sm:grid-cols-2">{scenes.map(s => <label key={s.id} className="choice overflow-hidden"><input type="radio" name="scene" className="sr-only" checked={picked?.id === s.id} onChange={() => pick(s)} /><Scene id={s.id} /><span className="p-3 text-sm font-semibold">{s.title}</span></label>)}
      <label className="choice overflow-hidden"><input type="radio" name="scene" className="sr-only" checked={!picked} onChange={() => pick(null)} /><span className="grid aspect-[4/3] place-items-center bg-midnight text-white"><Video size={40} aria-hidden /></span><span className="p-3 text-sm"><span className="block font-semibold">Your own camera</span><span className="text-slate-600">To try the camera screen. You write the observations.</span></span></label></div></fieldset>
    <div className="space-y-4"><TextField label="Customer" maxLength={120} placeholder="A fictional name" value={d.customer} onChange={e => setDraft({ ...d, customer: e.target.value })} /><TextField label="Phone" optional type="tel" maxLength={40} value={d.phone} onChange={e => setDraft({ ...d, phone: e.target.value })} /><TextArea label="The customer says" maxLength={400} rows={4} value={d.problem} onChange={e => setDraft({ ...d, problem: e.target.value })} />
      <label className="flex cursor-pointer gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-emerald-brand" checked={consent} onChange={e => setConsent(e.target.checked)} /><span>The customer agrees to show this and knows they can stop at any time.</span></label>
      <button className="button w-full" disabled={!ready}><Video size={18} aria-hidden />Start demonstration</button></div></div></Panel></form>;
}

type Note = { key: number; text: string; by: 'simulated' | 'contractor'; unsure?: boolean };
const OUTCOMES: [VisionOutcome, string, string][] = [['visit', 'Book a visit', 'You need to see it in person.'], ['callback', 'Call the customer back', 'You need to know more first.'], ['emergency', 'Send them to emergency services', 'Someone could get hurt.']];
function Session({ setup, onLeave }: { setup: Setup; onLeave: () => void }) {
  const { path } = useBusiness();
  const { rate } = useFeature('vision');
  const { scene } = setup;
  const [answer, setAnswer] = useState<VisionAnswer | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [stills, setStills] = useState<Blob[]>([]);
  const [text, setText] = useState('');
  const [outcome, setOutcome] = useState<VisionOutcome | null>(null);
  const [checked, setChecked] = useState(false);
  const [ended, setEnded] = useState<number | null>(null);
  const [saved, setSaved] = useState<{ session: VisionSession; request: RequestRow } | null>(null);
  const [sessionId] = useState(() => crypto.randomUUID());
  const look = useAction();
  const save = useAction();
  const next = useRef(0);
  const add = (n: Omit<Note, 'key'>[]) => setNotes(old => [...old, ...n.map(x => ({ ...x, key: ++next.current }))]);
  const observe = () => void look.run(async () => { const a = await api<VisionAnswer>(path('/vision/observe'), { sceneId: scene!.id, problem: setup.problem, key: sessionId }); setAnswer(a); add(a.observations.map(o => ({ text: o.text, by: 'simulated', unsure: o.unsure }))); if (a.safety.urgency === 'emergency') setOutcome('emergency'); });
  const submit = (e: FormEvent) => { e.preventDefault(); void save.run(async () => { setSaved(await api(path('/vision/sessions'), { sessionId, sceneId: scene?.id ?? null, customer: setup.customer, phone: setup.phone, problem: setup.problem, observations: notes.map(({ text: t, by }) => ({ text: t, by })), notes: text, outcome, seconds: Math.min(7200, Math.round(((ended ?? Date.now()) - setup.started) / 1000)), consent: true, checked })); toast('Session saved'); }); };
  if (saved) return <div className="grid items-start gap-5 xl:grid-cols-2"><Panel title="Session summary"><SafetyBanner safety={saved.session.safety} /><p className="mt-2 text-sm">{saved.session.summary}</p><p className="mt-3 border-t border-slate-100 pt-3 text-sm text-slate-600">0 credits used. A real session this long would use {plural(Math.max(1, Math.ceil(saved.session.seconds / 60)) * rate, 'credit')}, at {rate} a minute.</p><button type="button" className="button-quiet mt-4" onClick={onLeave}>Back to Live Vision</button></Panel><Panel title="Request for you"><RequestFacts d={saved.request.details} /><div className="mt-4"><RequestActions r={saved.request} onDone={onLeave} /></div></Panel></div>;
  return <form noValidate onSubmit={submit} className="grid items-start gap-5 xl:grid-cols-[1fr_26rem]">
    {answer && answer.safety.urgency === 'emergency' && <div className="xl:col-span-2"><SafetyBanner safety={answer.safety} /></div>}
    <div className="min-w-0 space-y-4">
      <section aria-label="Session picture" className="overflow-hidden rounded-xl bg-midnight text-white"><div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 text-sm"><p className="font-semibold">{ended ? 'Session ended' : `Session with ${setup.customer}`}</p><div className="flex items-center gap-3"><span className="rounded border border-white/40 px-2 py-0.5 text-xs font-semibold">{scene ? 'Drawing, not a real video' : 'This device only'}</span><Timer from={setup.started} to={ended} /></div></div>
        {scene ? <Scene id={scene.id} marks={answer?.observations} className={ended ? 'opacity-50' : ''} /> : ended ? <p className="grid h-64 place-items-center gap-2 bg-black text-slate-300"><VideoOff size={32} aria-hidden />The camera is off</p> : <div className="flex h-[30rem] max-h-[70vh] flex-col"><CameraStage onShot={s => setStills(old => [...old, s.thumb].slice(-4))} /></div>}
        <div className="flex flex-wrap items-center gap-2 px-4 py-3">{scene && !answer && !ended && <button type="button" className="inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md bg-white px-3.5 text-sm font-semibold text-midnight disabled:opacity-60" disabled={look.busy} onClick={observe}>{look.busy ? 'Looking…' : 'Describe what is visible'}</button>}{!ended && <button type="button" className="inline-flex min-h-10 cursor-pointer items-center rounded-md border border-white/40 px-3.5 text-sm font-semibold hover:bg-white/10" onClick={() => setEnded(Date.now())}>End session</button>}</div></section>
      <FormError error={look.error} />
      {stills.length > 0 && <div><div className="flex gap-2">{stills.map((b, i) => <BlobImage key={i} blob={b} alt={`Still picture ${i + 1}`} className="size-20 rounded object-cover" />)}</div><p className="mt-2 text-sm text-slate-600">Kept on this screen only. They are not analysed, uploaded or saved.</p></div>}
      <figure className="card p-4 text-sm"><figcaption className="text-slate-600">{setup.customer} says</figcaption><blockquote className="mt-1">“{setup.problem}”</blockquote></figure>
      {answer && <Panel title="Ask the customer"><ul className="space-y-2 text-sm">{answer.questions.map(q => <li key={q} className="flex gap-2"><ArrowRight size={16} aria-hidden className="mt-0.5 shrink-0 text-emerald-brand" />{q}</li>)}</ul></Panel>}
    </div>
    <div className="min-w-0 space-y-4">
      <Panel title="Observations"><p className="text-sm text-slate-600">What can be seen, in plain words. This is not a safety inspection or a diagnosis. Correct anything that is wrong.</p>
        {notes.length ? <ol className="mt-3 space-y-2">{notes.map((n, i) => <li key={n.key} className="flex items-start gap-2"><span aria-hidden className="mt-2 grid size-6 shrink-0 place-items-center rounded-full bg-midnight text-xs font-bold text-white">{i + 1}</span><div className="min-w-0 flex-1"><textarea aria-label={`Observation ${i + 1}`} rows={2} maxLength={200} className="input" value={n.text} onChange={e => setNotes(notes.map(x => (x.key === n.key ? { ...x, text: e.target.value } : x)))} /><p className="text-xs text-slate-600">{n.by === 'contractor' ? 'Added by you' : n.unsure ? 'Simulated, and not certain' : 'Simulated'}</p></div><button type="button" className="icon-button" aria-label={`Remove observation ${i + 1}`} onClick={() => setNotes(notes.filter(x => x.key !== n.key))}><Trash2 size={16} aria-hidden /></button></li>)}</ol> : <p className="mt-3 text-sm">{scene ? 'None yet. Choose “Describe what is visible”, or add your own.' : 'None yet. Add what you see.'}</p>}
        {notes.length < 20 && <button type="button" className="button-quiet mt-3" onClick={() => add([{ text: '', by: 'contractor' }])}><Plus size={16} aria-hidden />Add an observation</button>}</Panel>
      <Panel title="Your decision"><fieldset><legend className="label mb-2">Next step</legend><div className="space-y-2">{OUTCOMES.map(([id, name, why]) => <label key={id} className="choice p-3"><input type="radio" name="outcome" className="sr-only" checked={outcome === id} onChange={() => setOutcome(id)} /><span className="text-sm font-semibold">{name}</span><span className="text-sm text-slate-600">{why}</span></label>)}</div>{fieldError(save.error, 'outcome') && <p role="alert" className="mt-2 text-sm font-medium text-red-800">{save.error!.message}</p>}</fieldset>
        <div className="mt-4 space-y-4"><TextArea label="Your notes" optional maxLength={1000} value={text} onChange={e => setText(e.target.value)} /><label className="flex cursor-pointer gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-emerald-brand" checked={checked} onChange={e => setChecked(e.target.checked)} />I checked the observations myself.</label>{save.error?.field !== 'outcome' && <FormError error={save.error} />}
          <div className="flex flex-wrap gap-2"><button className="button" disabled={!checked || !outcome || save.busy}>{save.busy ? 'Saving…' : 'Save session'}</button><button type="button" className="button-quiet" onClick={onLeave}>Leave without saving</button></div></div></Panel></div>
  </form>;
}
function Timer({ from, to }: { from: number; to: number | null }) {
  const [now, setNow] = useState(Date.now());
  useEffect(() => { if (to) return; const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t); }, [to]);
  const s = Math.max(0, Math.round(((to ?? now) - from) / 1000));
  return <span className="tabular-nums">{Math.floor(s / 60)}:{String(s % 60).padStart(2, '0')}</span>;
}
function Sessions({ sessions }: { sessions: VisionSession[] }) {
  const { timezone } = useBusiness();
  return <Panel title="Past sessions" flush>{sessions.length ? <ul className="divide-y divide-slate-100 border-t border-slate-100">{sessions.map(s => <li key={s.id} className="px-5 py-4 text-sm"><p className="font-semibold">{s.title}, {s.customer}</p><p className="mt-0.5 text-slate-600">{dayAndTime(s.created_at, timezone)}, simulated</p><p className="mt-1 max-w-prose">{s.summary}</p></li>)}</ul> : <EmptyState icon={Video} title="No sessions yet">Saved sessions keep what you checked, never a video or picture.</EmptyState>}</Panel>;
}
