import { useEffect, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ChevronDown, CloudOff, CloudUpload, Images, RotateCcw, X } from 'lucide-react';
import { CAPTION_MAX, jobNumber, PHOTO_CATEGORIES, type JobDetail, type PhotoCategory } from '@tradegrid/shared';
import { useBusiness } from './business';
import { BlobImage, CameraStage } from './cameraStage';
import { PHOTO_LABEL, plural } from './format';
import JobPicker from './JobPicker';
import { usePhotos, type Shot } from './photoQueue';
import { DeviceList } from './Photos';
import { api, useAction, type ApiError } from './session';
import { Dialog, FormError, TextArea } from './ui';

export function DarkScreen({ children }: { children: ReactNode }) { return <main className="fixed inset-0 z-30 flex flex-col bg-midnight pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)] text-white">{children}</main>; }
export function CategoryChips({ value, onChange }: { value: PhotoCategory; onChange: (c: PhotoCategory) => void }) {
  return <div role="group" aria-label="Category" className="flex flex-wrap gap-1.5">{PHOTO_CATEGORIES.map(c => <button key={c} type="button" aria-pressed={c === value} className={`min-h-10 cursor-pointer rounded-full px-3.5 text-sm font-semibold ${c === value ? 'bg-white text-midnight' : 'bg-white/10 hover:bg-white/20'}`} onClick={() => onChange(c)}>{PHOTO_LABEL[c]}</button>)}</div>;
}
export type ChosenJob = { id: string; title: string; number: number | null };
/** The job named in the address, checked with the server so a stale link cannot file photos in the wrong place. */
export function useLinkedJob() {
  const { path } = useBusiness();
  const { jobs } = usePhotos();
  const [params] = useSearchParams();
  const id = params.get('job');
  const [chosen, setChosen] = useState<ChosenJob | null>(null);
  const [loaded, setLoaded] = useState<{ job?: ChosenJob; error?: ApiError }>({});
  const url = id && path(`/jobs/${encodeURIComponent(id)}`);
  useEffect(() => {
    if (!url) return;
    let active = true;
    api<JobDetail>(url).then(({ job }) => { if (active) setLoaded({ job }); }, (error: ApiError) => { if (active) setLoaded({ error }); });
    return () => { active = false; };
  }, [url]);
  const job: ChosenJob | undefined = chosen ?? loaded.job ?? (loaded.error?.status ? undefined : jobs?.find(j => j.id === id));
  return { job, problem: job ? undefined : loaded.error, choose: setChosen };
}

function SyncButton({ onOpen }: { onOpen: () => void }) {
  const { items, online, setup } = usePhotos();
  if (!items.length) return null;
  const sending = items.find(i => i.state === 'uploading');
  const failed = items.filter(i => i.state === 'failed').length;
  const text = failed ? `${failed} need attention` : setup?.storage === 'none' ? `${items.length} on this device` : sending ? `Uploading ${Math.round(sending.progress * 100)}%, ${items.length} left` : `${items.length} waiting`;
  return <button type="button" className={`flex min-h-10 cursor-pointer items-center gap-2 rounded-full px-3 text-xs font-semibold ${failed ? 'bg-red-700' : 'bg-white/15 hover:bg-white/25'}`} onClick={onOpen}>{online ? <CloudUpload size={16} aria-hidden /> : <CloudOff size={16} aria-hidden />}{online ? text : `Offline, ${text}`}</button>;
}

export default function CameraPage() {
  const { items, setup, setupError, retrySetup, add } = usePhotos();
  const { job, problem, choose } = useLinkedJob();
  const [shot, setShot] = useState<Shot | null>(null);
  const [category, setCategory] = useState<PhotoCategory>('progress');
  const [caption, setCaption] = useState('');
  const [picking, setPicking] = useState<'' | 'job' | 'save'>('');
  const [showing, setShowing] = useState(false);
  const [saved, setSaved] = useState(0);
  const { busy, error, run } = useAction();
  useEffect(() => { document.title = 'Camera | TradeGrid'; }, []);
  const save = (to: ChosenJob) => void run(async () => {
    await add(shot!, { jobId: to.id, jobTitle: to.title, category, caption: caption.trim() });
    setShot(null); setCaption(''); setSaved(n => n + 1);
  });
  const last = items.at(-1);
  return <DarkScreen>
    <h1 className="sr-only">Camera</h1>
    <div className="flex items-center gap-2 px-3 py-2">
      <Link to={job ? `/app/jobs/${job.id}?tab=photos` : '/app/photos'} aria-label="Close camera" className="grid size-10 shrink-0 place-items-center rounded-full hover:bg-white/15"><X size={22} aria-hidden /></Link>
      <button type="button" className="flex min-h-10 min-w-0 flex-1 cursor-pointer items-center gap-2 rounded-lg px-2 text-left hover:bg-white/10" onClick={() => setPicking('job')}><span className="min-w-0"><span className="block text-xs text-slate-300">{job ? `Filing under ${jobNumber(job.number)}` : 'No job chosen'}</span><span className="block truncate text-sm font-semibold">{job?.title ?? 'Choose a job'}</span></span><ChevronDown size={18} aria-hidden className="shrink-0" /></button>
      <SyncButton onOpen={() => setShowing(true)} />
    </div>
    {problem && <p role="alert" className="mx-3 mb-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">{problem.message} Choose a job for your photos.</p>}
    {setupError && <p role="alert" className="mx-3 mb-2 rounded-lg bg-red-50 p-3 text-sm text-red-900">Photos cannot be saved right now. {setupError.message} <button className="cursor-pointer font-semibold underline" onClick={retrySetup}>Try again</button></p>}
    {setup?.storage === 'none' && <p className="mx-3 mb-2 rounded-lg bg-amber-100 px-3 py-2 text-xs text-amber-950"><strong>Demonstration.</strong> Photo storage is not switched on yet, so photos stay on this device only and are not backed up.</p>}
    <p role="status" className="sr-only">{saved > 0 && `${plural(saved, 'photo')} saved`}</p>
    {shot ? <div className="flex min-h-0 flex-1 flex-col overflow-y-auto"><div className="min-h-48 flex-1 bg-black"><BlobImage blob={shot.photo} alt="The photo you just took" className="size-full object-contain" /></div>
      <div className="mx-auto w-full max-w-2xl shrink-0 space-y-3 p-4"><CategoryChips value={category} onChange={setCategory} />
        <div className="[&_.input]:text-midnight [&_.label_span]:text-slate-300"><TextArea label="Description" optional rows={2} maxLength={CAPTION_MAX} value={caption} onChange={e => setCaption(e.target.value)} /></div>
        <FormError error={error} />
        <div className="grid grid-cols-2 gap-2"><button type="button" className="button-quiet min-h-12 text-midnight" disabled={busy} onClick={() => setShot(null)}><RotateCcw size={16} aria-hidden />Retake</button><button type="button" className="btn hover:bg-white hover:text-midnight" disabled={busy} onClick={() => (job ? save(job) : setPicking('save'))}>{busy ? 'Saving…' : 'Save photo'}</button></div></div></div>
      : <CameraStage onShot={setShot} corner={last ? <button type="button" aria-label={`Photos on this device: ${items.length}`} className="relative cursor-pointer" onClick={() => setShowing(true)}><img src={last.thumb} alt="" className="size-14 rounded-lg border-2 border-white object-cover" /></button>
        : saved > 0 ? <Link to={job ? `/app/jobs/${job.id}?tab=photos` : '/app/photos'} className="grid justify-items-center gap-1 text-xs"><Images size={24} aria-hidden />{plural(saved, 'photo')}</Link> : null} />}
    {picking && <JobPicker onClose={() => setPicking('')} onPick={next => { const chosen = { id: next.id, title: next.title, number: next.number }; choose(chosen); if (picking === 'save') save(chosen); setPicking(''); }} />}
    {showing && <Dialog title="Photos on this device" onClose={() => setShowing(false)}><div className="mt-3"><DeviceList items={items} />{!items.length && <p className="text-sm">Everything is uploaded.</p>}</div></Dialog>}
  </DarkScreen>;
}
