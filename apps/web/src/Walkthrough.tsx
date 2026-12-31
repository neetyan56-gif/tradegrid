import { useEffect, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Camera, ClipboardCheck, Mic, Square, StickyNote, X } from 'lucide-react';
import { CAPTION_MAX, draftReport, jobNumber, REPORT_SECTIONS, SECTION_FOR, type JobDetail, type JobReport, type PhotoCategory, type ReportSection, type ReportText } from '@tradegrid/shared';
import { useBusiness } from './business';
import { CategoryChips, DarkScreen, useLinkedJob, type ChosenJob } from './CameraPage';
import { BlobImage, CameraStage } from './cameraStage';
import { fullDate, plural } from './format';
import JobPicker from './JobPicker';
import { usePhotos, type Shot } from './photoQueue';
import { ReportDocument } from './Report';
import { api, useAction, useSession } from './session';
import { ConfirmDialog, FormError, SelectField, TextArea, Toaster } from './ui';

type Entry = { id: string; photoId?: string; shot?: Shot; audio?: Blob; text: string; section: ReportSection; recording?: boolean };
const STEPS = ['Job', 'Capture', 'Review', 'Report', 'Share'] as const;
type Step = 0 | 1 | 2 | 3 | 4;
const EXAMPLE = 'Example of a transcription: the old part has been removed and the area is clean and dry.';

/** Records only while the person holds a recording open. The sound stays in this tab's memory and is never uploaded. */
function Recorder({ audio, onChange }: { audio?: Blob; onChange: (change: Partial<Entry>) => void }) {
  const recorder = useRef<MediaRecorder | null>(null);
  const [state, setState] = useState<'idle' | 'starting' | 'recording'>('idle');
  const [problem, setProblem] = useState('');
  const [url, setUrl] = useState<string>();
  useEffect(() => { if (!audio) { setUrl(undefined); return; } const next = URL.createObjectURL(audio); setUrl(next); return () => URL.revokeObjectURL(next); }, [audio]);
  const alive = useRef(true);
  useEffect(() => { alive.current = true; return () => { alive.current = false; if (recorder.current?.state === 'recording') recorder.current.stop(); }; }, []);
  async function start() {
    setProblem('');
    if (!navigator.mediaDevices?.getUserMedia || !('MediaRecorder' in window)) return setProblem('This browser cannot record sound. Type what you see instead.');
    setState('starting');
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const off = () => stream.getTracks().forEach(t => t.stop());
      if (!alive.current) return off();
      const parts: Blob[] = [];
      const next = new MediaRecorder(stream);
      next.ondataavailable = e => parts.push(e.data);
      next.onstop = () => { off(); if (alive.current) { setState('idle'); onChange({ recording: false, audio: new Blob(parts, { type: next.mimeType }) }); } };
      next.start();
      recorder.current = next;
      setState('recording');
      onChange({ recording: true }); // the page waits for the end, so no recording is lost
    } catch (e) { setState('idle'); setProblem((e as Error).name === 'NotAllowedError' ? 'Microphone access is blocked. Allow it in the site settings, or type what you see instead.' : 'No microphone was found. Type what you see instead.'); }
  }
  return <div className="space-y-2">{state === 'recording' ? <button type="button" className="button-danger min-h-11" onClick={() => recorder.current!.stop()}><Square size={16} aria-hidden />Stop recording</button>
    : <button type="button" className="button-quiet min-h-11 text-midnight" disabled={state === 'starting'} onClick={() => void start()}><Mic size={16} aria-hidden />{audio ? 'Record again' : 'Record what you see'}</button>}
    {state === 'recording' && <p role="status" className="text-sm font-medium">Recording. Speak now.</p>}{problem && <p role="alert" className="notice-error">{problem}</p>}
    {url && state === 'idle' && <audio controls src={url} aria-label="Your recording" className="h-10 w-full" />}</div>;
}
function Words({ entry, sample, onChange }: { entry: Entry; sample: boolean; onChange: (change: Partial<Entry>) => void }) {
  return <div className="space-y-3"><Recorder audio={entry.audio} onChange={onChange} />
    <TextArea label="Transcription" rows={3} maxLength={2000} value={entry.text} onChange={e => onChange({ text: e.target.value })} hint={entry.audio ? 'Automatic transcription is simulated: no speech service is connected, so nothing was written for you. Play the recording and type what you said.' : 'Record and then write it out, or just type.'} />
    {sample && <button type="button" className="link text-sm" onClick={() => onChange({ text: EXAMPLE })}>Insert an example (sample jobs only)</button>}
    <SelectField label="Goes under" value={entry.section} onChange={e => onChange({ section: e.target.value as ReportSection })}>{REPORT_SECTIONS.map(([id, title]) => <option key={id} value={id}>{title}</option>)}</SelectField></div>;
}

export default function Walkthrough() {
  const { path, info, timezone } = useBusiness();
  const { session } = useSession();
  const navigate = useNavigate();
  const { add, items, setup, setupError, retrySetup } = usePhotos();
  const { job, problem, choose } = useLinkedJob();
  const [step, setStep] = useState<Step>(0);
  const [picking, setPicking] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [entries, setEntries] = useState<Entry[]>([]);
  const [draft, setDraft] = useState<Entry | null>(null);
  const [category, setCategory] = useState<PhotoCategory>('progress');
  const [detail, setDetail] = useState<JobDetail>();
  const [text, setText] = useState<ReportText>();
  const [checked, setChecked] = useState(false);
  const [report, setReport] = useState<JobReport>();
  const { busy, error, run } = useAction();
  const unsaved = (entries.length > 0 || !!draft) && !report;
  useEffect(() => { document.title = 'Walkthrough | TradeGrid'; }, []);
  // shortcut: words and recordings live in this tab only, keep them with the photos if people lose walkthroughs.
  useEffect(() => { if (!unsaved) return; const warn = (e: BeforeUnloadEvent) => e.preventDefault(); window.addEventListener('beforeunload', warn); return () => window.removeEventListener('beforeunload', warn); }, [unsaved]);
  useEffect(() => { document.getElementById('step-title')?.focus(); }, [step]);

  const start = (chosen: ChosenJob) => void run(async () => { setDetail(await api<JobDetail>(path(`/jobs/${chosen.id}`))); setStep(1); });
  const pickCategory = (next: PhotoCategory) => { setCategory(next); setDraft(old => old && { ...old, section: SECTION_FOR[next] }); };
  const keep = () => void run(async () => {
    const photoId = draft!.shot && await add(draft!.shot, { jobId: job!.id, jobTitle: job!.title, category, caption: draft!.text.trim().slice(0, CAPTION_MAX) });
    setEntries(old => [...old, { ...draft!, photoId }]);
    setDraft(null);
  });
  const change = (id: string, next: Partial<Entry>) => setEntries(old => old.map(e => (e.id === id ? { ...e, ...next } : e)));
  const photos = entries.filter(e => e.photoId);
  const sample = !!detail?.job.sample;
  const generate = () => {
    const j = detail!.job;
    const facts = `${j.title} for ${j.customer_name}${j.address ? `, ${j.address}` : ''}. Walkthrough on ${fullDate(new Date().toISOString(), timezone)} by ${session!.user!.displayName}, with ${plural(photos.length, 'photo')}.`;
    setText(draftReport(facts, entries)); setChecked(false); setStep(3);
  };
  const approve = () => void run(async () => {
    const { id } = await api<{ id: string }>(path(`/jobs/${job!.id}/reports`), { text, photoIds: photos.map(p => p.photoId), checked });
    const all = await api<JobReport[]>(path(`/jobs/${job!.id}/reports`)).catch(() => []);
    setReport(all.find(r => r.id === id) ?? { id, approved_by: session!.user!.displayName, created_at: new Date().toISOString(), text: text!, photoIds: [], missingPhotos: photos.length });
    setStep(4);
  });
  const back = job ? `/app/jobs/${job.id}?tab=photos` : '/app/photos';
  const waiting = items.filter(i => photos.some(p => p.photoId === i.id)).length;
  const close = 'grid size-10 shrink-0 cursor-pointer place-items-center rounded-full hover:bg-white/15';
  const header = <header className="bg-midnight text-white print:hidden"><div className="mx-auto flex max-w-3xl items-center gap-2 px-3 py-2">{unsaved ? <button type="button" aria-label="Close walkthrough" className={close} onClick={() => setLeaving(true)}><X size={22} aria-hidden /></button> : <Link to={back} aria-label="Close walkthrough" className={close}><X size={22} aria-hidden /></Link>}
    <div className="min-w-0 flex-1"><h1 className="font-semibold">Walkthrough</h1><p className="truncate text-xs text-slate-300">{job ? `${jobNumber(job.number)}, ${job.title}` : 'No job chosen'}</p></div></div>
    <ol aria-label="Steps" className="mx-auto flex max-w-3xl gap-1.5 px-3 pb-3 text-xs">{STEPS.map((name, i) => <li key={name} aria-current={i === step ? 'step' : undefined} className={`flex-1 border-t-4 pt-1 ${i <= step ? 'border-emerald-brand' : 'border-white/20 text-slate-300'} ${i === step ? 'font-semibold' : ''}`}>{name}</li>)}</ol></header>;
  const dialogs = <>{picking && <JobPicker onClose={() => setPicking(false)} onPick={j => { choose({ id: j.id, title: j.title, number: j.number }); setPicking(false); }} />}
    {leaving && <ConfirmDialog title="Leave this walkthrough?" action="Leave" danger onConfirm={() => void navigate(back)} onClose={() => setLeaving(false)}><p>Your photos are saved. Your recordings and what you wrote for the report are lost.</p></ConfirmDialog>}</>;

  if (step === 1) return <DarkScreen>{header}{draft ? <div className="mx-auto w-full max-w-2xl flex-1 space-y-4 overflow-y-auto p-4 [&_.input]:text-midnight [&_.label+*]:text-midnight [&_.link]:text-white [&_p:not(.notice-error)]:text-slate-300">
    <h2 id="step-title" tabIndex={-1} className="font-semibold outline-none">{draft.shot ? 'What does this photo show?' : 'Add an observation'}</h2>
    {draft.shot && <><BlobImage blob={draft.shot.photo} alt="The photo you just took" className="max-h-[35dvh] w-full rounded-lg bg-black object-contain" /><CategoryChips value={category} onChange={pickCategory} /></>}
    <Words entry={draft} sample={sample} onChange={next => setDraft(old => old && { ...old, ...next })} /><FormError error={error} />
    <div className="grid grid-cols-2 gap-2"><button type="button" className="button-quiet min-h-12 text-midnight" disabled={busy || draft.recording} onClick={() => setDraft(null)}>{draft.shot ? 'Retake' : 'Cancel'}</button><button type="button" className="btn hover:bg-white hover:text-midnight" disabled={busy || draft.recording || (!draft.shot && !draft.text.trim())} onClick={keep}>{busy ? 'Saving…' : 'Keep it'}</button></div></div>
    : <><div className="flex items-center justify-between gap-2 px-3 pb-2 text-sm"><p role="status">{entries.length ? `${plural(entries.length, 'observation')} so far` : 'Take a photo, then say what it shows.'}</p><button type="button" className="button-quiet text-midnight" disabled={!entries.length} onClick={() => setStep(2)}>Finish</button></div>
      <CameraStage onShot={shot => setDraft({ id: crypto.randomUUID(), shot, text: '', section: SECTION_FOR[category] })} corner={<button type="button" className="grid cursor-pointer justify-items-center gap-1 rounded-lg p-1 text-xs hover:bg-white/10" onClick={() => setDraft({ id: crypto.randomUUID(), text: '', section: 'outstanding' })}><StickyNote size={22} aria-hidden />Note only</button>} /></>}{dialogs}</DarkScreen>;

  const title = 'text-xl font-bold outline-none';
  return <div className="min-h-screen">{header}<main className="mx-auto max-w-3xl space-y-5 p-4 pb-12 md:py-8">
    {setup?.storage === 'none' && step < 4 && <p className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm"><strong>Demonstration storage.</strong> Cloud storage is not switched on, so photos from this walkthrough stay on this device. The written report is saved to the job.</p>}
    {step === 0 && <><h2 id="step-title" tabIndex={-1} className={title}>Document a job as you walk through it</h2>
      <ul className="grid gap-4 text-sm sm:grid-cols-3">{([[Camera, 'Take photos', 'They are filed under the job.'], [Mic, 'Say what you see', 'Recordings stay on this device and are never uploaded.'], [ClipboardCheck, 'Check the report', 'Nothing is saved as a report until you approve it.']] as const).map(([Icon, name, note]) => <li key={name} className="flex gap-3"><Icon size={20} aria-hidden className="mt-0.5 shrink-0 text-emerald-brand" /><span><strong className="block">{name}</strong>{note}</span></li>)}</ul>
      <p className="notice"><strong>Simulated AI.</strong> No AI service is connected yet. The report is sorted by simple rules, using only your own words. TradeGrid does not look at your photos or add findings.</p>
      {problem && <p role="alert" className="notice-error">{problem.message}</p>}{setupError && <p role="alert" className="notice-error">Photos cannot be saved right now. {setupError.message} <button className="link" onClick={retrySetup}>Try again</button></p>}<FormError error={error} />
      <div className="flex flex-wrap gap-2">{job ? <><button type="button" className="btn" disabled={busy || !setup} onClick={() => start(job)}>{busy ? 'Starting…' : 'Start walkthrough'}</button><button type="button" className="button-quiet" onClick={() => setPicking(true)}>Change job</button></> : <button type="button" className="btn" onClick={() => setPicking(true)}>Choose a job</button>}</div></>}
    {step === 2 && <><h2 id="step-title" tabIndex={-1} className={title}>Review what you said</h2><p className="text-sm text-slate-600">Correct the words and choose where each one goes in the report. Anything left empty is not used.</p>
      {entries.map((e, i) => <section key={e.id} aria-label={`Observation ${i + 1}`} className="card grid gap-4 p-4 sm:grid-cols-[12rem_1fr]"><div>{e.shot ? <BlobImage blob={e.shot.thumb} alt={`Photo for observation ${i + 1}`} className="aspect-[4/3] w-full rounded-md bg-slate-100 object-contain" /> : <p className="text-sm text-slate-600">No photo</p>}<button type="button" className="link mt-2 text-sm" onClick={() => setEntries(old => old.filter(x => x.id !== e.id))}>Leave out of the report</button></div><Words entry={e} sample={sample} onChange={next => change(e.id, next)} /></section>)}
      <div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={!entries.length || entries.some(e => e.recording)} onClick={generate}>Create report</button><button type="button" className="button-quiet" disabled={entries.some(e => e.recording)} onClick={() => setStep(1)}>Add more</button></div></>}
    {step === 3 && text && <><h2 id="step-title" tabIndex={-1} className={title}>Check the report</h2><p className="notice"><strong>Simulated AI draft.</strong> Sorted by simple rules from what you wrote. Change anything that is wrong or missing.</p>
      {REPORT_SECTIONS.map(([id, name]) => <TextArea key={id} label={name} rows={id === 'summary' ? 5 : 3} maxLength={6000} value={text[id]} onChange={e => setText({ ...text, [id]: e.target.value })} />)}
      <section><h3 className="text-sm font-semibold">Attached photographs</h3>{photos.length ? <ul className="mt-2 grid grid-cols-3 gap-2 sm:grid-cols-5">{photos.map((p, i) => <li key={p.id}><BlobImage blob={p.shot!.thumb} alt={`Attached photograph ${i + 1}`} className="aspect-square w-full rounded-md object-cover" /></li>)}</ul> : <p className="mt-1 text-sm text-slate-600">None.</p>}
        {waiting > 0 && <p role="status" className="mt-2 text-sm text-slate-600">{plural(waiting, 'photo')} not uploaded yet. The report shows {waiting === 1 ? 'it' : 'them'} once {waiting === 1 ? 'it arrives' : 'they arrive'}.</p>}</section>
      <label className="flex cursor-pointer items-start gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-5 shrink-0 accent-emerald-brand" checked={checked} onChange={e => setChecked(e.target.checked)} /><span>I have read this report and it matches what I saw. I understand it is not a certified inspection.</span></label>
      <FormError error={error} /><div className="flex flex-wrap gap-2"><button type="button" className="btn" disabled={busy || !checked} onClick={approve}>{busy ? 'Approving…' : 'Approve report'}</button><button type="button" className="button-quiet" onClick={() => setStep(2)}>Back</button></div></>}
    {step === 4 && report && <><h2 id="step-title" tabIndex={-1} className={`${title} print:hidden`}>Report approved</h2><p className="text-sm text-slate-600 print:hidden">It is saved with {info.workspace.name}’s job, under Photos.</p><div className="card p-5 print:border-0 print:p-0"><ReportDocument jobId={job!.id} report={report} /></div><Link className="button-quiet print:hidden" to={back}>Back to the job</Link></>}
  </main>{dialogs}<Toaster /></div>;
}
