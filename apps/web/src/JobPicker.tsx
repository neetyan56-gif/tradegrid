import { useState } from 'react';
import { LocateFixed, MapPin, Search } from 'lucide-react';
import { jobNumber, suggestJobs, type JobMatch, type PhotoJob } from '@tradegrid/shared';
import { useBusiness } from './business';
import { usePhotos } from './photoQueue';
import { api, useApi, useSettled } from './session';
import { Dialog, SampleTag, StatusTag, TextField } from './ui';

const REASONS = {
  inaccurate: 'Your phone is too unsure of where it is to suggest a job. Choose one below.',
  no_coordinates: 'None of your open jobs has a map position yet, so TradeGrid cannot tell which is closest. Choose one below.',
  none_near: 'None of your open jobs is close to here. Choose one below.',
  denied: 'Location is blocked for TradeGrid, which is fine: the camera works without it. Choose a job below.',
  unavailable: 'Your phone could not find its location. Choose a job below.',
};
/** Asked once, when the person taps the button. The position stays on this device and is not saved. */
const position = () => new Promise<GeolocationPosition>((resolve, reject) => {
  if (!navigator.geolocation) reject(new Error('unavailable'));
  else navigator.geolocation.getCurrentPosition(resolve, e => reject(new Error(e.code === e.PERMISSION_DENIED ? 'denied' : 'unavailable')), { enableHighAccuracy: true, timeout: 15_000, maximumAge: 0 });
});
const far = (metres: number) => (metres < 1000 ? `${Math.max(10, Math.round(metres / 10) * 10)} m away` : `${(metres / 1000).toFixed(1)} km away`);

function Option({ job, metres, onPick }: { job: PhotoJob; metres?: number; onPick: (job: PhotoJob) => void }) {
  return <button type="button" className="flex w-full cursor-pointer items-start gap-3 rounded-lg border border-slate-200 p-3 text-left text-sm hover:border-slate-400" onClick={() => onPick(job)}>
    <span className="min-w-0 flex-1"><span className="block font-semibold">{job.title}</span><span className="block text-slate-600">{jobNumber(job.number)}, {job.customer_name}</span>{job.address && <span className="block text-slate-600">{job.address}</span>}
      <span className="mt-1.5 flex flex-wrap gap-1.5"><StatusTag status={job.status} />{!!job.assigned && <span className="tag bg-slate-100">Assigned to you</span>}<SampleTag show={job.sample} /></span></span>
    {metres !== undefined && <span className="shrink-0 font-medium">{far(metres)}</span>}</button>;
}
/** Location only suggests. A photo is never filed until the person taps a job. */
export default function JobPicker({ onPick, onClose }: { onPick: (job: PhotoJob) => void; onClose: () => void }) {
  const { path } = useBusiness();
  const { jobs: known } = usePhotos();
  const [text, setText] = useState('');
  const q = useSettled(text.trim());
  const found = useApi<PhotoJob[]>(path(`/photos/jobs?q=${encodeURIComponent(q)}`));
  const [near, setNear] = useState<{ busy?: boolean; matches: JobMatch[]; note?: string }>({ matches: [] });
  // Without a connection, the jobs loaded when the app opened can still be chosen.
  const offline = !!found.error && !!known;
  const match = (j: PhotoJob) => `${j.title} ${j.customer_name} ${j.address ?? ''}`.toLowerCase().includes(q.toLowerCase());
  const jobs = offline ? known.filter(match) : found.data;
  async function locate() {
    setNear({ busy: true, matches: [] });
    try {
      const { coords } = await position();
      const nearby = await api<PhotoJob[]>(path('/photos/jobs?located=1')).catch(() => known ?? []);
      const { matches, problem } = suggestJobs(coords, nearby);
      setNear({ matches, note: problem && REASONS[problem] });
    } catch (e) { setNear({ matches: [], note: REASONS[(e as Error).message as 'denied'] ?? REASONS.unavailable }); }
  }
  return <Dialog title="Choose the job" onClose={onClose}><div className="mt-3 space-y-4">
    <div><button type="button" className="button-quiet w-full" disabled={near.busy} onClick={() => void locate()}><LocateFixed size={16} aria-hidden />{near.busy ? 'Finding jobs near you…' : 'Suggest jobs near me'}</button>
      <p className="mt-1.5 text-xs text-slate-600">Reads your location once, on this device only. It is not saved or sent, and nobody is tracked.</p></div>
    {near.note && <p role="status" className="notice">{near.note}</p>}
    {near.matches.length > 0 && <section aria-label="Suggested jobs"><h3 className="mb-2 flex items-center gap-2 text-sm font-semibold"><MapPin size={16} aria-hidden className="text-emerald-brand" />Are you at one of these? Tap to confirm.</h3><div className="space-y-2">{near.matches.map(m => <Option key={m.job.id} job={m.job} metres={m.metres} onPick={onPick} />)}</div>
      {near.matches.some(m => m.job.sample) && <p className="mt-1.5 text-xs text-slate-600">Sample jobs use made-up places.</p>}</section>}
    <div className="relative"><TextField label="Search your jobs" type="search" value={text} onChange={e => setText(e.target.value)} style={{ paddingLeft: '2.25rem' }} /><Search size={16} aria-hidden className="pointer-events-none absolute bottom-3 left-3 text-slate-500" /></div>
    {offline && <p role="status" className="text-sm text-slate-600">No connection. These are the jobs from when you opened TradeGrid.</p>}
    {found.error && !offline && <p role="alert" className="notice-error">{found.error.message}</p>}
    {!jobs && !found.error && <p role="status" className="text-sm text-slate-600">Loading your jobs…</p>}
    {jobs && (jobs.length ? <section aria-label="All jobs" className="space-y-2">{jobs.map(j => <Option key={j.id} job={j} onPick={onPick} />)}</section> : <p role="status" className="text-sm text-slate-600">{q ? 'No job matches. Try the customer’s name or the street.' : 'You have no open jobs. Photos are always filed under a job, so one has to exist first.'}</p>)}
  </div></Dialog>;
}
