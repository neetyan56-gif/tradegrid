import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { CalendarDays, ChevronLeft, ChevronRight, MapPin, Plus } from 'lucide-react';
import { addDays, localDate, parseTime, weekStart, type JobRow, type Page } from '@tradegrid/shared';
import { useBusiness } from './business';
import { clock, dateLabel, plural } from './format';
import { useFilters } from './Jobs';
import { useApi } from './session';
import { EmptyState, Loaded, PageHeader, Panel, PreviewTag, PriorityTag, SampleTag, Segments, StatusDot, StatusTag } from './ui';

const VIEWS = [['month', 'Month'], ['week', 'Week'], ['day', 'Day'], ['upcoming', 'Upcoming'], ['sites', 'Job sites']] as const;
type View = typeof VIEWS[number][0];

export default function Calendar() {
  const { path, today, timezone, manager } = useBusiness();
  const { get, set } = useFilters();
  const view: View = VIEWS.find(([id]) => id === get('view'))?.[0] ?? 'week';
  const date = /^20\d\d-\d\d-\d\d$/.test(get('date')) && !Number.isNaN(Date.parse(get('date'))) ? get('date') : today;
  const moving = view === 'month' || view === 'week' || view === 'day';
  const first = `${date.slice(0, 7)}-01`;
  const nextMonth = `${addDays(first, 31).slice(0, 7)}-01`;
  const from = view === 'month' ? weekStart(first) : view === 'week' ? weekStart(date) : view === 'day' ? date : today;
  const length = { month: (Date.parse(addDays(weekStart(addDays(nextMonth, -1)), 7)) - Date.parse(from)) / 86_400_000, week: 7, day: 1, upcoming: 30, sites: 30 }[view];
  const state = useApi<Page<JobRow>>(path(`/jobs?from=${from}&to=${addDays(from, length - 1)}`));
  const go = (way: 1 | -1) => set({ date: view === 'month' ? (way > 0 ? nextMonth : `${addDays(first, -1).slice(0, 7)}-01`) : addDays(date, way * length) });
  const short = { month: 'short', day: 'numeric' } as const;
  const range = view === 'day' ? dateLabel(from) : view === 'month' ? dateLabel(first, { month: 'long', year: 'numeric' }) : moving ? `${dateLabel(from, short)} to ${dateLabel(addDays(from, 6), { ...short, year: 'numeric' })}` : 'Next 30 days';
  return <>
    <PageHeader title="Calendar" intro={`Times are shown in ${timezone.replaceAll('_', ' ')}. To reschedule, open the job and choose Edit.`}>{manager && <Link className="button" to={`/app/jobs/new?date=${moving && date >= today ? date : today}`}><Plus size={16} aria-hidden />Schedule a job</Link>}</PageHeader>
    <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
      <div className="flex items-center gap-2">{moving && <><button type="button" className="button-quiet px-2.5" aria-label={`Previous ${view}`} onClick={() => go(-1)}><ChevronLeft size={18} aria-hidden /></button><button type="button" className="button-quiet" onClick={() => set({ date: '' })}>Today</button><button type="button" className="button-quiet px-2.5" aria-label={`Next ${view}`} onClick={() => go(1)}><ChevronRight size={18} aria-hidden /></button></>}<h2 aria-live="polite" className="ml-1 font-semibold">{range}</h2></div>
      <Segments<View> label="Calendar view" value={view} options={VIEWS} onChange={v => set({ view: v === 'week' ? '' : v })} />
    </div>
    <Loaded state={state} what="the calendar">{({ items, total }) => {
      const jobs = items.filter(j => j.status !== 'cancelled');
      const on = (d: string) => jobs.filter(j => localDate(parseTime(j.scheduled_start!), timezone) === d);
      return <div className={state.loading ? 'opacity-60' : ''}>
        {total > items.length && <p className="notice mb-4">Showing the first {items.length} of {total} jobs.</p>}
        {view === 'month' ? <Month days={Array.from({ length }, (_, i) => addDays(from, i))} month={first.slice(0, 7)} on={on} /> : view === 'week' ? <Week days={Array.from({ length: 7 }, (_, i) => addDays(from, i))} on={on} /> : view === 'sites' ? <Sites jobs={jobs} />
          : view === 'day' ? <div className="card">{on(from).length ? <Agenda jobs={on(from)} /> : <EmptyState icon={CalendarDays} title="Nothing booked this day" />}</div>
            : jobs.length ? <div className="space-y-4">{[...new Set(jobs.map(j => localDate(parseTime(j.scheduled_start!), timezone)))].map(d => <Panel key={d} title={d === today ? `Today, ${dateLabel(d)}` : dateLabel(d)} flush><Agenda jobs={on(d)} /></Panel>)}</div>
              : <div className="card"><EmptyState icon={CalendarDays} title="Nothing booked in the next 30 days">Jobs with a date appear here.</EmptyState></div>}
      </div>;
    }}</Loaded>
  </>;
}

const Agenda = ({ jobs }: { jobs: JobRow[] }) => {
  const { timezone } = useBusiness();
  return <ul className="divide-y divide-slate-100">{jobs.map(j => <li key={j.id}><Link to={`/app/jobs/${j.id}`} className="grid gap-x-6 gap-y-1 px-5 py-4 text-sm hover:bg-slate-50 sm:grid-cols-[9rem_1fr_auto]"><span className="font-semibold">{clock(j.scheduled_start!, timezone)}{j.scheduled_end && <span className="block font-normal text-slate-600">to {clock(j.scheduled_end, timezone)}</span>}</span><span className="min-w-0"><span className="block font-semibold">{j.title}</span><span className="block text-slate-600">{j.customer_name}{j.address && `, ${j.address}`}</span><span className="block text-slate-600">{j.assignees ?? 'Nobody assigned'}</span></span><span className="flex flex-wrap items-start gap-1.5"><StatusTag status={j.status} /><PriorityTag priority={j.priority} /><SampleTag show={j.sample} /></span></Link></li>)}</ul>;
};
function Month({ days, month, on }: { days: string[]; month: string; on: (d: string) => JobRow[] }) {
  const { today, timezone } = useBusiness();
  return <ol className="card grid grid-cols-7 gap-px overflow-hidden bg-slate-200">
    {days.slice(0, 7).map(d => <li key={`name-${d}`} aria-hidden className="bg-white px-1 py-2 text-center text-xs font-medium text-slate-600 lg:px-3 lg:text-left">{dateLabel(d, { weekday: 'short' })}</li>)}
    {days.map(d => { const jobs = on(d); return <li key={d} className={`min-h-16 min-w-0 lg:min-h-28 ${d.startsWith(month) ? 'bg-white' : 'bg-slate-50'} ${d === today ? 'shadow-[inset_0_3px_0_var(--color-emerald-brand)]' : ''}`}>
      <Link to={`?view=day&date=${d}`} className={`flex flex-col items-center gap-1 p-1.5 text-sm hover:bg-slate-100 max-lg:min-h-16 lg:items-start lg:px-3 ${d === today ? 'font-bold' : d.startsWith(month) ? 'font-medium' : 'text-slate-500'}`}><span className="sr-only">{dateLabel(d)}, {plural(jobs.length, 'job')}</span><span aria-hidden>{Number(d.slice(8))}</span>{jobs.length > 0 && <span aria-hidden className="tag bg-midnight px-2 text-white lg:hidden">{jobs.length}</span>}</Link>
      {jobs.length > 0 && <ul className="hidden space-y-1 px-1.5 pb-2 lg:block">{jobs.slice(0, 3).map(j => <li key={j.id}><Link to={`/app/jobs/${j.id}`} title={j.title} className="flex items-center gap-1.5 rounded px-1.5 py-1 text-xs hover:bg-slate-100"><StatusDot status={j.status} /><span className="truncate">{clock(j.scheduled_start!, timezone)} {j.title}</span></Link></li>)}{jobs.length > 3 && <li><Link to={`?view=day&date=${d}`} className="block px-1.5 py-1 text-xs font-semibold hover:underline">{jobs.length - 3} more</Link></li>}</ul>}</li>; })}</ol>;
}
function Week({ days, on }: { days: string[]; on: (d: string) => JobRow[] }) {
  const { today, timezone } = useBusiness();
  return <ol className="card grid divide-slate-200 max-lg:divide-y lg:grid-cols-7 lg:divide-x">{days.map(d => { const jobs = on(d); return <li key={d} className="min-w-0 lg:min-h-[28rem]"><h3 className={`flex items-baseline gap-2 px-3 py-2.5 text-sm font-medium lg:border-b lg:border-slate-200 ${d === today ? 'bg-emerald-brand/10 shadow-[inset_0_3px_0_var(--color-emerald-brand)]' : 'text-slate-600'}`}><Link className="py-0.5 hover:underline" to={`?view=day&date=${d}`}>{dateLabel(d, { weekday: 'short', month: 'short', day: 'numeric' })}</Link>{d === today && <span className="text-xs font-semibold text-midnight">Today</span>}</h3>
    {jobs.length ? <ul className="space-y-2 p-2">{jobs.map(j => <li key={j.id}><Link to={`/app/jobs/${j.id}`} className="block rounded-md border border-slate-200 p-2.5 text-sm hover:border-slate-400"><span className="block text-xs font-semibold">{clock(j.scheduled_start!, timezone)}</span><span className="mt-0.5 block font-medium break-words">{j.title}</span><span className="mt-0.5 block truncate text-xs text-slate-600">{j.assignees ?? 'Nobody assigned'}</span><span className="mt-2 block"><StatusTag status={j.status} /></span></Link></li>)}</ul> : <p className="px-3 pb-3 text-sm text-slate-600 lg:pt-3">No jobs</p>}</li>; })}</ol>;
}

/** Shows where saved coordinates lie relative to each other. There are no streets, distances or live positions. */
function Sites({ jobs }: { jobs: JobRow[] }) {
  const { timezone } = useBusiness();
  const placed = jobs.filter(j => j.latitude !== null && j.longitude !== null);
  const [lats, lons] = [placed.map(j => j.latitude!), placed.map(j => j.longitude!)];
  const spot = (n: number, all: number[]) => { const [low, high] = [Math.min(...all), Math.max(...all)]; return high === low ? 50 : 12 + (n - low) / (high - low) * 76; };
  const pins: ReactNode = placed.map((j, i) => <span key={j.id} title={j.title} className="absolute grid size-8 -translate-1/2 place-items-center rounded-full bg-emerald-brand text-sm font-bold text-midnight ring-4 ring-white" style={{ left: `${spot(j.longitude!, lons)}%`, top: `${100 - spot(j.latitude!, lats)}%` }}>{i + 1}</span>);
  const list = [...placed, ...jobs.filter(j => !placed.includes(j))];
  return <div className="grid items-start gap-5 lg:grid-cols-2">
    <Panel title="Position preview" action={<PreviewTag />}><div aria-hidden className="relative aspect-[4/3] overflow-hidden rounded-lg border border-slate-200 bg-[#F5F7FA] bg-[linear-gradient(#e2e8f0_1px,transparent_1px),linear-gradient(90deg,#e2e8f0_1px,transparent_1px)] bg-[size:2.5rem_2.5rem]">{pins}{!placed.length && <p className="absolute inset-0 grid place-items-center p-6 text-center text-sm text-slate-600">No job in the next 30 days has coordinates yet.</p>}</div>
      <p className="mt-3 text-sm text-slate-600">This is not a street map. It shows how sites lie relative to each other, north at the top. Only sample jobs have coordinates, and those are fictional.</p></Panel>
    <Panel title={plural(jobs.length, 'scheduled site')} flush>{list.length ? <ol className="divide-y divide-slate-100">{list.map((j, i) => <li key={j.id}><Link to={`/app/jobs/${j.id}`} className="flex gap-4 px-5 py-3 text-sm hover:bg-slate-50"><span className="grid size-7 shrink-0 place-items-center rounded-full bg-slate-100 font-semibold">{i < placed.length ? i + 1 : <MapPin size={14} aria-hidden />}</span><span className="min-w-0"><span className="block font-medium">{j.title}</span><span className="block text-slate-600">{j.address ?? 'No address yet'}</span><span className="block text-slate-600">{dateLabel(localDate(parseTime(j.scheduled_start!), timezone), { weekday: 'short', month: 'short', day: 'numeric' })}, {clock(j.scheduled_start!, timezone)}</span></span></Link></li>)}</ol> : <EmptyState icon={MapPin} title="No scheduled sites">Schedule a job with an address to list it here.</EmptyState>}</Panel>
  </div>;
}
