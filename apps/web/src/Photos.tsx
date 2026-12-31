import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, ClipboardCheck, Columns2, Download, FileText, Grid2X2, ImageOff, List, Pencil, RefreshCw, Trash2, X } from 'lucide-react';
import { CAPTION_MAX, jobNumber, PHOTO_CATEGORIES, type JobDetail, type JobReport, type Page, type Photo, type PhotoCategory, type PhotoFilters } from '@tradegrid/shared';
import { useBusiness } from './business';
import { BlobImage } from './cameraStage';
import { dayAndTime, PHOTO_LABEL, plural } from './format';
import JobPicker from './JobPicker';
import { SearchBox, useFilters } from './Jobs';
import { usePhotos, type DevicePhoto } from './photoQueue';
import { ReportDocument } from './Report';
import { api, useAction, useApi } from './session';
import { ConfirmDialog, Dialog, EmptyState, FormError, Loaded, PageHeader, Pagination, Panel, SampleTag, Segments, SelectField, TextArea, TextField, toast } from './ui';

const TONE: Record<PhotoCategory, string> = { before: 'bg-slate-200 text-slate-800', progress: 'bg-blue-100 text-blue-900', after: 'bg-[#d3ede4] text-midnight', issue: 'bg-red-100 text-red-900', inspection: 'bg-violet-100 text-violet-900', materials: 'bg-amber-100 text-amber-900', other: 'bg-slate-100 text-slate-700' };
const CategoryTag = ({ category }: { category: PhotoCategory }) => <span className={`tag ${TONE[category]}`}>{PHOTO_LABEL[category]}</span>;
const describe = (p: Photo) => p.caption ?? `${PHOTO_LABEL[p.category]} photo, ${p.job_title}`;
/** Every picture comes through the API, which checks access each time. None has a public address. */
export function usePhotoUrl() { const { path } = useBusiness(); return (id: string, query = '') => `/api/v1${path(`/photos/${id}/content${query}`)}`; }
function Picture({ src, alt, className }: { src: string; alt: string; className: string }) {
  const [failed, setFailed] = useState(false);
  return failed ? <span role="img" aria-label={`${alt}. The picture could not be loaded.`} className={`grid place-items-center bg-slate-100 text-slate-500 ${className}`}><ImageOff size={24} aria-hidden /></span> : <img src={src} alt={alt} loading="lazy" className={className} onError={() => setFailed(true)} />;
}

/** Photos that are saved here and not uploaded yet. Only the signed-in member's own are ever listed. */
export function DeviceList({ items }: { items: DevicePhoto[] }) {
  const { setup, online, retry, remove, open } = usePhotos();
  const [full, setFull] = useState<{ item: DevicePhoto; blob: Blob } | null>(null);
  const [removing, setRemoving] = useState<DevicePhoto | null>(null);
  const [moving, setMoving] = useState<DevicePhoto | null>(null);
  const { busy, error, run } = useAction();
  const status = (i: DevicePhoto) => (i.state === 'uploading' ? `Uploading, ${Math.round(i.progress * 100)}%` : i.state === 'failed' ? `Not uploaded. ${i.error}` : setup?.storage === 'none' ? 'On this device only' : !online ? 'Waiting for a connection' : i.error ?? 'Waiting to upload');
  return <><FormError error={error} /><ul className="divide-y divide-slate-100">{items.map(i => <li key={i.id} className="flex gap-3 py-3 text-sm">
    <button type="button" aria-label={`Open ${PHOTO_LABEL[i.category].toLowerCase()} photo`} className="size-16 shrink-0 cursor-pointer" onClick={() => void run(async () => setFull({ item: i, blob: await open(i.id) }))}><img src={i.thumb} alt="" className="size-full rounded-md object-cover" /></button>
    <div className="min-w-0 flex-1"><p className="truncate font-semibold">{i.jobTitle}</p><p className="truncate text-slate-600">{PHOTO_LABEL[i.category]}{i.caption && `, ${i.caption}`}</p><p className={i.state === 'failed' ? 'text-red-800' : 'text-slate-600'}>{status(i)}</p>
      {i.state === 'uploading' && <progress aria-label="Upload progress" className="mt-1 h-1.5 w-full accent-emerald-brand" value={i.progress} />}
      {i.state !== 'uploading' && <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1">{setup?.storage !== 'none' && <button className="link" onClick={() => void run(() => retry(i.id))}>Try now</button>}{i.state === 'failed' && <button className="link" onClick={() => setMoving(i)}>Choose another job</button>}<button className="link" onClick={() => setRemoving(i)}>Delete</button></div>}</div></li>)}</ul>
    {full && <Dialog title={full.item.jobTitle} onClose={() => setFull(null)}><BlobImage blob={full.blob} alt={full.item.caption || `${PHOTO_LABEL[full.item.category]} photo`} className="mt-3 max-h-[70vh] w-full rounded-lg bg-slate-100 object-contain" /></Dialog>}
    {moving && <JobPicker onClose={() => setMoving(null)} onPick={job => { setMoving(null); void run(() => retry(moving.id, job)); }} />}
    {removing && <ConfirmDialog title="Delete this photo from the device?" action="Delete photo" danger busy={busy} error={error} onConfirm={() => void run(async () => { await remove(removing.id); setRemoving(null); })} onClose={() => setRemoving(null)}><p>It has not been uploaded, so this is the only copy.</p></ConfirmDialog>}</>;
}
function DevicePanel({ jobId }: { jobId?: string }) {
  const { items } = usePhotos();
  const mine = jobId ? items.filter(i => i.jobId === jobId) : items;
  return mine.length ? <Panel title={`On this device (${mine.length})`} className="mb-4"><DeviceList items={mine} /></Panel> : null;
}
function StorageNotice() {
  const { setup, setupError, retrySetup } = usePhotos();
  if (setupError) return <p role="alert" className="notice-error mb-4">New photos cannot be saved right now. {setupError.message} <button className="link" onClick={retrySetup}>Try again</button></p>;
  if (setup?.storage === 'none') return <p className="mb-4 rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm"><strong>Demonstration storage.</strong> Private cloud storage is not switched on for this site. Photos you take stay locked on this device, are not backed up, and nobody else can see them. They upload by themselves once storage is on. Sample photos below are drawings.</p>;
  if (setup?.storage === 'local') return <p className="notice mb-4"><strong>Development storage.</strong> Photos are kept in a folder on this computer that imitates cloud storage.</p>;
  return null;
}

/** Changing or deleting is offered only where the API allows it, and the API checks again. */
function EditPhoto({ photo, onClose, onSaved }: { photo: Photo; onClose: () => void; onSaved: () => void }) {
  const { path } = useBusiness();
  const [category, setCategory] = useState(photo.category);
  const [caption, setCaption] = useState(photo.caption ?? '');
  const { busy, error, run } = useAction();
  return <Dialog title="Edit photo details" onClose={onClose}><form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path(`/photos/${photo.id}`), { category, caption }, 'PATCH'); toast('Photo updated'); onSaved(); }); }}>
    <SelectField label="Category" value={category} onChange={e => setCategory(e.target.value as PhotoCategory)}>{PHOTO_CATEGORIES.map(c => <option key={c} value={c}>{PHOTO_LABEL[c]}</option>)}</SelectField>
    <TextArea label="Description" optional maxLength={CAPTION_MAX} value={caption} onChange={e => setCaption(e.target.value)} /><FormError error={error} />
    <div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={onClose}>Cancel</button><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save changes'}</button></div></form></Dialog>;
}
function Viewer({ items, start, onClose, onChanged, onCompare }: { items: Photo[]; start: string; onClose: () => void; onChanged: () => void; onCompare: (jobId: string) => void }) {
  const { path, timezone } = useBusiness();
  const url = usePhotoUrl();
  const ref = useRef<HTMLDialogElement>(null);
  const [id, setId] = useState(start);
  const [dialog, setDialog] = useState<'' | 'edit' | 'delete'>('');
  const { busy, error, run } = useAction();
  useEffect(() => { const d = ref.current!; if (!d.open) d.showModal(); return () => d.close(); }, []);
  const at = Math.max(0, items.findIndex(p => p.id === id));
  const photo = items[at]!;
  const go = (step: number) => { const next = items[at + step]; if (next) setId(next.id); };
  const tool = 'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-3 text-sm font-semibold hover:bg-white/15';
  const remove = () => void run(async () => { await api(path(`/photos/${photo.id}`), undefined, 'DELETE'); toast('Photo deleted'); onClose(); onChanged(); });
  return <dialog ref={ref} aria-label="Photo viewer" className="h-dvh max-h-dvh w-screen max-w-none bg-midnight text-white" onCancel={e => { if (e.target === ref.current) { e.preventDefault(); onClose(); } }}
    onKeyDown={e => { if (dialog) return; if (e.key === 'ArrowLeft') go(-1); if (e.key === 'ArrowRight') go(1); }}>
    <div className="flex h-full flex-col"><div className="flex items-center justify-between gap-2 px-3 py-2"><p className="text-sm text-slate-300">{at + 1} of {items.length}</p><button type="button" aria-label="Close" className="grid size-10 cursor-pointer place-items-center rounded-full hover:bg-white/15" onClick={onClose}><X size={22} /></button></div>
      <div className="relative min-h-0 flex-1 bg-black"><Picture key={photo.id} src={url(photo.id)} alt={describe(photo)} className="size-full object-contain" />
        {at > 0 && <button type="button" aria-label="Previous photo" className="absolute top-1/2 left-2 grid size-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/60 hover:bg-black" onClick={() => go(-1)}><ChevronLeft size={26} /></button>}
        {at < items.length - 1 && <button type="button" aria-label="Next photo" className="absolute top-1/2 right-2 grid size-12 -translate-y-1/2 cursor-pointer place-items-center rounded-full bg-black/60 hover:bg-black" onClick={() => go(1)}><ChevronRight size={26} /></button>}</div>
      <div className="flex max-h-[45dvh] flex-wrap items-start justify-between gap-x-8 gap-y-3 overflow-y-auto px-4 py-3 text-sm"><div className="min-w-0 max-w-prose"><p className="flex flex-wrap items-center gap-2"><CategoryTag category={photo.category} />{!!photo.sample && <span className="tag border border-dashed border-slate-400">Sample</span>}</p>
        <p className="mt-2 text-base font-semibold break-words">{photo.caption ?? 'No description'}</p><p className="mt-1"><Link className="underline underline-offset-4" to={`/app/jobs/${photo.job_id}?tab=photos`} onClick={onClose}>{jobNumber(photo.job_number)}, {photo.job_title}</Link></p>
        <p className="mt-1 text-slate-300">Taken {dayAndTime(photo.taken_at, timezone)} by {photo.uploader ?? 'someone who left'}<br />Uploaded {dayAndTime(photo.uploaded_at, timezone)}</p></div>
        <div className="-ml-3 flex flex-wrap"><button type="button" className={tool} onClick={() => onCompare(photo.job_id)}><Columns2 size={16} aria-hidden />Compare</button><a className={tool} href={url(photo.id, '?download=1')} download><Download size={16} aria-hidden />Download</a>
          {!!photo.can_edit && <><button type="button" className={tool} onClick={() => setDialog('edit')}><Pencil size={16} aria-hidden />Edit</button><button type="button" className={tool} onClick={() => setDialog('delete')}><Trash2 size={16} aria-hidden />Delete</button></>}</div></div></div>
    <div className="text-midnight">{dialog === 'edit' && <EditPhoto photo={photo} onClose={() => setDialog('')} onSaved={() => { setDialog(''); onChanged(); }} />}
      {dialog === 'delete' && <ConfirmDialog title="Delete this photo?" action="Delete photo" danger busy={busy} error={error} onConfirm={remove} onClose={() => setDialog('')}><p>It is removed for everyone in your business and cannot be brought back.</p></ConfirmDialog>}</div>
  </dialog>;
}

function Compare({ jobId, jobs, onClose }: { jobId?: string; jobs: PhotoFilters['jobs']; onClose: () => void }) {
  const [job, setJob] = useState(jobId ?? '');
  return <Dialog title="Before and after" onClose={onClose}><div className="mt-3 space-y-4">
    {!jobId && <SelectField label="Project" value={job} onChange={e => setJob(e.target.value)}><option value="">Choose a project</option>{jobs.map(j => <option key={j.id} value={j.id}>{jobNumber(j.number)}, {j.title}</option>)}</SelectField>}
    {job && <CompareJob key={job} jobId={job} />}</div></Dialog>;
}
function CompareJob({ jobId }: { jobId: string }) {
  const { path, timezone } = useBusiness();
  const url = usePhotoUrl();
  const before = useApi<Page<Photo>>(path(`/photos?job=${jobId}&category=before`));
  const after = useApi<Page<Photo>>(path(`/photos?job=${jobId}&category=after`));
  const [chosen, setChosen] = useState<{ before?: string; after?: string }>({});
  const [split, setSplit] = useState(50);
  const state = before.error ? before : after;
  return <Loaded state={{ ...state, data: before.data && after.data }} what="photos to compare">{() => {
    const [olds, news] = [before.data!.items, after.data!.items];
    // The first "before" and the latest "after" show the most change.
    const [a, b] = [olds.find(p => p.id === chosen.before) ?? olds.at(-1), news.find(p => p.id === chosen.after) ?? news[0]];
    if (!a || !b) return <p role="status" className="text-sm">This job needs at least one photo marked Before and one marked After. {a ? 'There is no After photo yet.' : b ? 'There is no Before photo yet.' : 'It has neither yet.'}</p>;
    const option = (p: Photo) => <option key={p.id} value={p.id}>{dayAndTime(p.taken_at, timezone)}{p.caption && `, ${p.caption}`}</option>;
    return <><figure className="relative aspect-[4/3] overflow-hidden rounded-lg bg-midnight"><img src={url(b.id)} alt={`After: ${describe(b)}`} className="absolute inset-0 size-full object-contain" /><img src={url(a.id)} alt={`Before: ${describe(a)}`} className="absolute inset-0 size-full bg-midnight object-contain" style={{ clipPath: `inset(0 ${100 - split}% 0 0)` }} />
      <span aria-hidden className="absolute inset-y-0 w-1 -translate-x-1/2 bg-white shadow" style={{ left: `${split}%` }} /><span className="tag absolute top-2 left-2 bg-midnight text-white">Before</span><span className="tag absolute top-2 right-2 bg-emerald-brand text-white">After</span></figure>
      <label className="block text-sm font-semibold">Slide to compare<input type="range" min={0} max={100} value={split} aria-valuetext={`${split}% before`} className="mt-1 h-8 w-full cursor-pointer accent-emerald-brand" onChange={e => setSplit(Number(e.target.value))} /></label>
      <div className="grid gap-3 sm:grid-cols-2"><SelectField label="Before photo" value={a.id} onChange={e => setChosen({ ...chosen, before: e.target.value })}>{olds.map(option)}</SelectField><SelectField label="After photo" value={b.id} onChange={e => setChosen({ ...chosen, after: e.target.value })}>{news.map(option)}</SelectField></div></>;
  }}</Loaded>;
}

function Library({ jobId }: { jobId?: string }) {
  const { path, timezone } = useBusiness();
  const { uploaded } = usePhotos();
  const { get, set, params } = useFilters();
  const url = usePhotoUrl();
  const query = new URLSearchParams([...params].filter(([k]) => ['q', 'job', 'category', 'uploader', 'from', 'to', 'page'].includes(k)));
  if (jobId) query.set('job', jobId);
  const state = useApi<Page<Photo>>(path(`/photos?${query}`));
  const filters = useApi<PhotoFilters>(path('/photos/filters'));
  const [open, setOpen] = useState('');
  const [comparing, setComparing] = useState<{ jobId?: string } | null>(null);
  const [more, setMore] = useState(false);
  const extra = more ? '' : 'max-sm:hidden';
  const list = get('view') === 'list';
  const { reload } = state;
  const reloadFilters = filters.reload;
  const refresh = () => { reload(); reloadFilters(); };
  useEffect(() => { if (uploaded) { reload(); reloadFilters(); } }, [uploaded, reload, reloadFilters]);
  const filtered = ['q', 'category', 'uploader', 'from', 'to', ...(jobId ? [] : ['job'])].some(get);
  return <>
    <div className={`card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 ${jobId ? 'xl:grid-cols-5' : 'xl:grid-cols-6'}`}>
      <SearchBox label="Search photos" value={get('q')} onSearch={q => set({ q })} />
      <div className={extra}><SelectField label="Category" value={get('category')} onChange={e => set({ category: e.target.value })}><option value="">All categories</option>{PHOTO_CATEGORIES.map(c => <option key={c} value={c}>{PHOTO_LABEL[c]}</option>)}</SelectField></div>
      <button type="button" className="button-quiet sm:hidden" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer filters' : jobId ? 'Category, person and date' : 'Category, project, person and date'}</button>
      {!jobId && <div className={extra}><SelectField label="Project" value={get('job')} onChange={e => set({ job: e.target.value })}><option value="">All projects</option>{filters.data?.jobs.map(j => <option key={j.id} value={j.id}>{jobNumber(j.number)}, {j.title}</option>)}</SelectField></div>}
      <div className={extra}><SelectField label="Taken by" value={get('uploader')} onChange={e => set({ uploader: e.target.value })}><option value="">Anyone</option>{filters.data?.people.map(p => <option key={p.id} value={p.id}>{p.name}</option>)}</SelectField></div>
      <div className={extra}><TextField label="From" type="date" value={get('from')} onChange={e => set({ from: e.target.value })} /></div>
      <div className={extra}><TextField label="To" type="date" value={get('to')} onChange={e => set({ to: e.target.value })} /></div>
    </div>
    <Loaded state={state} what="photos">{({ items, total, page, pageSize }) => <>
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><p role="status" className="text-sm text-slate-600">{plural(total, 'photo')}{filtered && <button className="link ml-3" onClick={() => set({ q: '', category: '', job: '', uploader: '', from: '', to: '' })}>Clear filters</button>}</p>
        <div className="flex flex-wrap gap-2"><button type="button" className="button-quiet" onClick={() => setComparing({ jobId: jobId || get('job') || undefined })}><Columns2 size={16} aria-hidden />Before and after</button>
          <div role="group" aria-label="View" className="flex rounded-md border border-slate-300 bg-white p-0.5">{([['', 'Grid', Grid2X2], ['list', 'List', List]] as const).map(([id, name, Icon]) => <button key={name} type="button" aria-label={`${name} view`} aria-pressed={list === (id === 'list')} className={`grid size-9 cursor-pointer place-items-center rounded ${list === (id === 'list') ? 'bg-midnight text-white' : 'hover:bg-slate-100'}`} onClick={() => set({ view: id, page: String(page) })}><Icon size={16} aria-hidden /></button>)}</div></div></div>
      {!items.length ? <div className="card"><EmptyState icon={Camera} title={filtered ? 'No photos match these filters' : 'No photos yet'} action={!filtered && <Link className="button" to={jobId ? `/app/camera?job=${jobId}` : '/app/camera'}><Camera size={16} aria-hidden />Take a photo</Link>}>{filtered ? 'Try a different search, or clear the filters.' : 'Photos taken with the TradeGrid camera are filed here by job. They stay out of your phone’s own photo gallery.'}</EmptyState></div>
        : list ? <ul className="card divide-y divide-slate-100">{items.map(p => <li key={p.id}><button type="button" className="flex w-full cursor-pointer items-center gap-4 p-3 text-left text-sm hover:bg-slate-50" onClick={() => setOpen(p.id)}><Picture src={url(p.id, '?size=thumb')} alt="" className="h-16 w-20 shrink-0 rounded-md object-cover" />
          <span className="min-w-0 flex-1"><span className="block truncate font-semibold">{describe(p)}</span>{!jobId && <span className="block truncate text-slate-600">{jobNumber(p.job_number)}, {p.job_title}</span>}<span className="block truncate text-slate-600">{dayAndTime(p.taken_at, timezone)}, {p.uploader}</span></span><span className="flex shrink-0 flex-col items-end gap-1.5 sm:flex-row"><SampleTag show={p.sample} /><CategoryTag category={p.category} /></span></button></li>)}</ul>
          : <ul className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-6">{items.map(p => <li key={p.id}><button type="button" className="card group block w-full cursor-pointer overflow-hidden text-left text-sm hover:border-slate-400" onClick={() => setOpen(p.id)}><span className="relative block aspect-[4/3] bg-slate-100"><Picture src={url(p.id, '?size=thumb')} alt="" className="size-full object-cover" /><span className="absolute top-2 left-2"><CategoryTag category={p.category} /></span>{!!p.sample && <span className="tag absolute right-2 bottom-2 bg-white text-slate-600">Sample</span>}</span>
            <span className="block p-3"><span className="block truncate font-semibold">{describe(p)}</span>{!jobId && <span className="block truncate text-slate-600">{p.job_title}</span>}<span className="block truncate text-xs text-slate-600">{dayAndTime(p.taken_at, timezone)}</span></span></button></li>)}</ul>}
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} />
      {items.some(p => p.id === open) && <Viewer items={items} start={open} onClose={() => setOpen('')} onChanged={refresh} onCompare={id => { setOpen(''); setComparing({ jobId: id }); }} />}</>}</Loaded>
    {comparing && <Compare jobId={comparing.jobId} jobs={filters.data?.jobs ?? []} onClose={() => setComparing(null)} />}
  </>;
}

export function CompanyPhotos() {
  const { manager } = useBusiness();
  return <><PageHeader title="Company Photos" intro={manager ? 'Work photos from every job, taken with the TradeGrid camera.' : 'Work photos from the jobs you are assigned to.'}><Link className="button-quiet" to="/app/walkthrough"><ClipboardCheck size={16} aria-hidden />Walkthrough</Link><Link className="button" to="/app/camera"><Camera size={16} aria-hidden />Open camera</Link></PageHeader>
    <StorageNotice /><DevicePanel /><Library /></>;
}

function Reports({ jobId }: { jobId: string }) {
  const { path, timezone } = useBusiness();
  const { uploaded } = usePhotos();
  const state = useApi<JobReport[]>(path(`/jobs/${jobId}/reports`));
  const [open, setOpen] = useState('');
  const { reload } = state;
  useEffect(() => { if (uploaded) reload(); }, [uploaded, reload]);
  if (!state.data?.length && !state.error) return null;
  return <Panel title="Walkthrough reports" className="mt-5" flush>{state.error ? <p role="alert" className="notice-error m-5 mt-0">{state.error.message} <button className="link" onClick={reload}><RefreshCw size={14} aria-hidden className="inline" /> Try again</button></p>
    : <ul className="divide-y divide-slate-100 border-t border-slate-100">{state.data!.map(r => <li key={r.id}><button type="button" className="flex w-full cursor-pointer items-center gap-3 px-5 py-3 text-left text-sm hover:bg-slate-50" onClick={() => setOpen(r.id)}><FileText size={18} aria-hidden className="shrink-0 text-emerald-brand" /><span className="min-w-0"><span className="block truncate font-semibold">{r.text.summary}</span><span className="block text-slate-600">Approved by {r.approved_by}, {dayAndTime(r.created_at, timezone)}</span></span></button></li>)}</ul>}
    {state.data?.filter(r => r.id === open).map(r => <Dialog key={r.id} title="Walkthrough report" onClose={() => setOpen('')}><div className="mt-3"><ReportDocument jobId={jobId} report={r} /></div></Dialog>)}</Panel>;
}
export function JobPhotos({ job }: { job: JobDetail['job'] }) {
  const { path } = useBusiness();
  return <><div className="mb-4 flex flex-wrap gap-2"><Link className="button" to={`/app/camera?job=${job.id}`}><Camera size={16} aria-hidden />Take photos</Link><Link className="button-quiet" to={`/app/walkthrough?job=${job.id}`}><ClipboardCheck size={16} aria-hidden />Start walkthrough</Link></div>
    <StorageNotice /><DevicePanel jobId={job.id} /><Library key={path(job.id)} jobId={job.id} /><Reports jobId={job.id} /></>;
}
