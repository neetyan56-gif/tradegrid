import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react';
import { ArrowRight, Plus, Trash2, Video, VideoOff } from 'lucide-react';
import { type RequestRow, type SceneObservation, type VisionAnswer, type VisionInfo, type VisionOutcome, type VisionScene, type VisionSession } from '@tradegrid/shared';
import { useBusiness } from './business';
import { BlobImage, CameraStage } from './cameraStage';
import { fieldError } from './Customers';
import { dayAndTime, plural } from './format';
import { FeaturePage, RequestActions, RequestFacts, SafetyBanner, useFeature } from './Requests';
import { api, useAction, useApi } from './session';
import { EmptyState, FormError, Loaded, Panel, TextArea, TextField, toast } from './ui';

/* Drawn stand-ins for a customer's video. Positions match the prepared observations. */
const metal = '#94a3b8';
const SCENE: Record<string, { alt: string; art: ReactNode }> = {
  sink: { alt: 'Drawing of an open cabinet under a sink, with water dripping from the pipe', art: <><rect width="400" height="300" fill="#5b4636" /><rect x="28" y="52" width="344" height="226" fill="#3a2c22" /><path d="M28 256h344v22H28z" fill="#6f5643" /><path d="M0 0h400v40H0z" fill="#cbd5e1" /><path d="M110 40h180l-16 44H126z" fill="#e2e8f0" /><path d="M192 84h16v60h-16z" fill={metal} /><path d="M200 138v26a24 24 0 0 0 48 0v-14h80" fill="none" stroke={metal} strokeWidth="16" /><path d="M186 124h28v12h-28zM234 142h28v12h-28z" fill="#64748b" /><path d="M300 54v62M340 54v62" stroke="#b45309" strokeWidth="7" /><path d="M289 94h22M329 94h22" stroke="#dc2626" strokeWidth="9" strokeLinecap="round" /><ellipse cx="190" cy="262" rx="92" ry="12" fill="#7dd3fc" opacity=".85" />{[0, 1, 2].map(i => <path key={i} className="motion-safe:animate-bounce" style={{ animationDelay: `${i * 0.3}s` }} d={`M${206 + i * 7} ${196 + i * 18}q-6 10 0 14q6-4 0-14z`} fill="#7dd3fc" />)}<path d="M52 196h46v60H52z" fill="#0e7490" /><path d="M62 182h26v14H62z" fill="#155e75" /></> },
  panel: { alt: 'Drawing of an open breaker panel with one dark breaker', art: <><rect width="400" height="300" fill="#b8bfc8" /><path d="M170 0q30 60 90 24q20-16 14-24z" fill="#8d8a80" opacity=".7" /><path d="M136 56h172v220H136z" fill="#475569" /><path d="M150 70h144v192H150z" fill="#1e293b" /><path d="M136 56L64 78v220l72-22z" fill="#64748b" /><path d="M76 180h8v26h-8z" fill="#1e293b" />{Array.from({ length: 12 }, (_, i) => { const x = i % 2 ? 226 : 164, y = 84 + Math.floor(i / 2) * 28, burnt = i === 5; return <g key={i}><path d={`M${x} ${y}h54v20h-54z`} fill={burnt ? '#1c0f0a' : '#334155'} /><path d={`M${x + (i % 2 ? 6 : 34)} ${y + 5}h14v10h-14z`} fill={burnt ? '#44251a' : '#e2e8f0'} /></g>; })}<ellipse cx="248" cy="150" rx="44" ry="26" fill="#1c0f0a" opacity=".55" /></> },
  unit: { alt: 'Drawing of an outdoor heat pump covered in ice, with leaves beside it', art: <><rect width="400" height="300" fill="#a9bccb" /><path d="M0 212h400v88H0z" fill="#e8eef3" /><path d="M0 0h400v120H0z" fill="#b4533c" />{[24, 48, 72, 96].map(y => <path key={y} d={`M0 ${y}h400`} stroke="#8f3f2c" strokeWidth="2" />)}<rect x="88" y="44" width="210" height="202" rx="8" fill="#cbd5e1" /><circle cx="192" cy="142" r="78" fill="#475569" />{[20, 40, 60].map(r => <circle key={r} cx="192" cy="142" r={r} fill="none" stroke="#cbd5e1" strokeWidth="3" />)}<path d="M192 64v156M114 142h156" stroke="#cbd5e1" strokeWidth="3" /><path d="M96 70q40-26 92-16t100 14q10 60-4 92q8 40-10 66q-44 18-96 6q-52 10-82-8q6-44-2-82q-6-40 2-72z" fill="#f0f9ff" opacity=".72" />{[110, 138, 170, 204, 240, 270].map((x, i) => <path key={x} d={`M${x} 226l7 ${30 + (i % 3) * 8}l7-${30 + (i % 3) * 8}z`} fill="#f0f9ff" />)}{[[300, 232], [318, 244], [336, 236], [310, 252], [330, 256], [348, 250], [322, 226]].map(([x, y], i) => <ellipse key={i} cx={x} cy={y} rx="13" ry="7" transform={`rotate(${i * 37} ${x} ${y})`} fill={i % 2 ? '#b45309' : '#92400e'} />)}</> },
};
function Scene({ id, marks, className = '' }: { id: string; marks?: SceneObservation[]; className?: string }) {
  return <div className={`relative aspect-[4/3] w-full overflow-hidden ${className}`}><svg viewBox="0 0 400 300" role="img" aria-label={SCENE[id]!.alt} className="size-full">{SCENE[id]!.art}</svg>{marks?.map((o, i) => <span key={i} aria-hidden style={{ left: `${o.x * 100}%`, top: `${o.y * 100}%` }} className="absolute grid size-8 -translate-1/2 place-items-center rounded-full border-2 border-white bg-midnight text-sm font-bold text-white shadow">{i + 1}</span>)}</div>;
}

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
