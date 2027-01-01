import { Link } from 'react-router-dom';
import { Camera, CheckCircle2, ClipboardList, MapPin, Package, Pause, Phone, Play, StickyNote } from 'lucide-react';
import { jobNumber, localDate, parseTime, type JobStatus, type WorkDay, type WorkDayJob } from '@tradegrid/shared';
import { useBusiness } from './business';
import { JobList } from './Dashboard';
import { clock, dateLabel, day, plural } from './format';
import { api, useAction, useApi, useSession } from './session';
import { EmptyState, Loaded, PriorityTag, SampleTag, StatusTag, toast } from './ui';

/** The home screen of someone in the field: what to do now, where, and the few buttons that go with it. */
export default function MyDay() {
  const { path, today, info, manager } = useBusiness();
  const { session } = useSession();
  const state = useApi<WorkDay>(path('/my-day'));
  return <div className="mx-auto max-w-2xl">
    <h1 className="text-2xl font-bold">{dateLabel(today)}</h1>
    <p className="mt-0.5 mb-5 text-slate-600">{manager ? 'The jobs you are assigned to yourself, as your field workers see theirs.' : `Hello ${session!.user!.displayName.split(' ')[0]}. Here’s your work at ${info.workspace.name}.`}</p>
    <Loaded state={state} what="your day">{data => <Day data={data} reload={state.reload} />}</Loaded>
  </div>;
}
function Day({ data: { today, open, upcoming, done }, reload }: { data: WorkDay; reload: () => void }) {
  const { timezone } = useBusiness();
  const when = (j: WorkDayJob) => localDate(parseTime(j.scheduled_start!), timezone);
  const waiting = open.filter(j => j.status === 'scheduled');
  const groups = [
    ['In progress', open.filter(j => j.status === 'in_progress')],
    ['Today', waiting.filter(j => when(j) === today)],
    ['On hold', open.filter(j => j.status === 'on_hold')],
    ['Not finished from earlier', waiting.filter(j => when(j) < today)],
  ] as const;
  return <div className="space-y-6">
    {!open.length && <div className="card"><EmptyState icon={ClipboardList} title={done.length ? 'That’s everything for today' : 'Nothing booked for you today'}>{upcoming.length ? 'Your next jobs are below.' : 'When someone assigns you to a job, it shows up here.'}</EmptyState></div>}
    {groups.map(([title, jobs]) => jobs.length > 0 && <section key={title}><h2 className="mb-2 font-semibold">{title}</h2><div className="space-y-3">{jobs.map(j => <JobCard key={j.id} job={j} reload={reload} />)}</div></section>)}
    {upcoming.length > 0 && <section><h2 className="mb-2 font-semibold">Coming up</h2><div className="card overflow-hidden"><JobList jobs={upcoming} time={j => <>{day(j.scheduled_start!, timezone)}<br />{clock(j.scheduled_start!, timezone)}</>} empty={null} /></div></section>}
    {done.length > 0 && <section><h2 className="mb-2 font-semibold">Completed today</h2><div className="card overflow-hidden"><JobList jobs={done} empty={null} /></div></section>}
  </div>;
}
function JobCard({ job: j, reload }: { job: WorkDayJob; reload: () => void }) {
  const { path, timezone, today } = useBusiness();
  const { busy, error, run } = useAction();
  const mark = (status: JobStatus, said: string) => void run(async () => { await api(path(`/jobs/${j.id}/status`), { status }); toast(said); reload(); });
  const big = 'min-h-12 flex-1 text-base';
  const more = (tab: string, Icon: typeof Package, label: string) => <Link to={`/app/jobs/${j.id}?tab=${tab}`} className="flex min-h-12 items-center justify-center gap-2 text-sm font-medium hover:bg-slate-50"><Icon size={16} aria-hidden />{label}</Link>;
  return <article aria-label={j.title} className="card overflow-hidden">
    <div className="space-y-3 p-4">
      <div><p className="flex flex-wrap items-center gap-2"><strong className="text-lg">{j.scheduled_start ? `${localDate(parseTime(j.scheduled_start), timezone) !== today ? `${day(j.scheduled_start, timezone)}, ` : ''}${clock(j.scheduled_start, timezone)}${j.scheduled_end ? ` to ${clock(j.scheduled_end, timezone)}` : ''}` : 'No time set'}</strong><StatusTag status={j.status} /><PriorityTag priority={j.priority} /><SampleTag show={j.sample} /></p>
        <h3 className="mt-1 text-lg leading-snug font-semibold break-words"><Link to={`/app/jobs/${j.id}`} className="py-0.5 underline-offset-4 hover:underline">{j.title}</Link></h3><p className="text-sm text-slate-600">{jobNumber(j.number)}, {j.customer_name}</p></div>
      <ul className="space-y-1.5 text-sm"><li className="flex gap-2.5"><MapPin size={18} aria-hidden className="shrink-0" />{j.address ?? 'No address yet'}</li>{j.customer_phone && <li className="flex gap-2.5"><Phone size={18} aria-hidden className="shrink-0" /><a className="link" href={`tel:${j.customer_phone}`}>{j.customer_phone}</a></li>}</ul>
      {j.description && <div className="rounded-lg bg-slate-100 p-3 text-sm"><p className="font-semibold">Instructions</p><p className="mt-0.5 line-clamp-6 break-words whitespace-pre-wrap">{j.description}</p></div>}
      {error && <p role="alert" className="notice-error">{error.message}</p>}
      <div className="flex flex-wrap gap-2">
        {j.status === 'in_progress' ? <><button type="button" className={`button ${big} max-sm:basis-full`} disabled={busy} onClick={() => mark('completed', 'Marked completed')}><CheckCircle2 size={18} aria-hidden />Complete</button><button type="button" className={`button-quiet ${big}`} disabled={busy} onClick={() => mark('on_hold', 'Put on hold')}><Pause size={18} aria-hidden />Hold</button></>
          : <button type="button" className={`button ${big}`} disabled={busy} onClick={() => mark('in_progress', j.status === 'on_hold' ? 'Job resumed' : 'Job started')}><Play size={18} aria-hidden />{j.status === 'on_hold' ? 'Resume job' : 'Start job'}</button>}
        <Link className={`button-quiet ${big}`} to={`/app/camera?job=${j.id}`}><Camera size={18} aria-hidden />Photo</Link>
      </div>
    </div>
    <div className="grid grid-cols-3 divide-x divide-slate-100 border-t border-slate-100">{more('materials', Package, plural(j.materials, 'material'))}{more('notes', StickyNote, plural(j.notes, 'note'))}{more('photos', Camera, plural(j.photos, 'photo'))}</div>
  </article>;
}
