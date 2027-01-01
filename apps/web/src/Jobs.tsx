import { useEffect, useState } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { ClipboardList, Plus, Search } from 'lucide-react';
import { JOB_STATUSES, jobNumber, type JobRow, type Page, type TeamMember } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dayAndTime, plural, STATUS_LABEL } from './format';
import { useApi } from './session';
import { EmptyState, Loaded, PageHeader, Pagination, PriorityTag, SampleTag, SelectField, StatusTag, TextField } from './ui';

/** Filters live in the address, so Back, refresh and shared links keep them. */
export function useFilters() {
  const [params, setParams] = useSearchParams();
  const set = (changes: Record<string, string>) => setParams(() => {
    // From the address itself: a search that waited for the typing to stop must not undo a filter chosen meanwhile.
    const next = new URLSearchParams(window.location.search);
    if (!('page' in changes)) next.delete('page');
    for (const [key, value] of Object.entries(changes)) if (value) next.set(key, value); else next.delete(key);
    return next;
  }, { replace: true });
  return { get: (key: string) => params.get(key) ?? '', set, params };
}
export function SearchBox({ label, value, onSearch }: { label: string; value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  useEffect(() => setText(value), [value]);
  useEffect(() => {
    if (text.trim() === value) return;
    const timer = setTimeout(() => onSearch(text.trim()), 300);
    return () => clearTimeout(timer);
  }, [text]);
  return <div className="relative"><TextField label={label} type="search" value={text} onChange={e => setText(e.target.value)} style={{ paddingLeft: '2.25rem' }} /><Search size={16} aria-hidden className="pointer-events-none absolute bottom-3 left-3 text-slate-500" /></div>;
}

function WorkerFilter({ value, onChange }: { value: string; onChange: (id: string) => void }) {
  const { path } = useBusiness();
  const team = useApi<TeamMember[]>(path('/team'));
  return <SelectField label="Worker" value={value} onChange={e => onChange(e.target.value)}><option value="">Anyone</option>{team.data?.map(m => <option key={m.id} value={m.id}>{m.name}</option>)}</SelectField>;
}
export default function Jobs() {
  const { path, manager, timezone } = useBusiness();
  const { get, set, params } = useFilters();
  const query = new URLSearchParams([...params].filter(([k]) => ['q', 'status', 'from', 'to', 'worker', 'sort', 'archived', 'page'].includes(k)));
  // Open jobs come first: finished work is one choice away and does not bury today's.
  if (!get('status') && !get('archived')) query.set('status', 'open');
  if (get('status') === 'all') query.delete('status');
  const state = useApi<Page<JobRow>>(path(`/jobs?${query}`));
  const [more, setMore] = useState(false);
  const extra = more ? '' : 'max-sm:hidden';
  const filtered = ['q', 'status', 'from', 'to', 'worker', 'archived'].some(get);
  const when = (j: JobRow) => (j.scheduled_start ? dayAndTime(j.scheduled_start, timezone) : 'Not scheduled');
  return <>
    <PageHeader title="Jobs" intro={manager ? 'Every job in your business, from first request to completed work.' : 'Jobs you are assigned to.'}>{manager && <Link className="button" to="/app/jobs/new"><Plus size={16} aria-hidden />New job</Link>}</PageHeader>
    <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
      <SearchBox label="Search jobs" value={get('q')} onSearch={q => set({ q })} />
      <SelectField label="Status" value={get('archived') ? 'archived' : get('status')} onChange={e => set(e.target.value === 'archived' ? { status: '', archived: '1' } : { status: e.target.value, archived: '' })}>
        <option value="">Open jobs</option><option value="all">All jobs</option>{JOB_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}<option value="archived">Archived</option></SelectField>
      <button type="button" className="button-quiet sm:hidden" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Fewer filters' : 'Date, worker and sorting'}</button>
      <div className={extra}><TextField label="From" type="date" value={get('from')} onChange={e => set({ from: e.target.value })} /></div>
      <div className={extra}><TextField label="To" type="date" value={get('to')} onChange={e => set({ to: e.target.value })} /></div>
      {manager && <div className={extra}><WorkerFilter value={get('worker')} onChange={worker => set({ worker })} /></div>}
      <div className={extra}><SelectField label="Sort by" value={get('sort')} onChange={e => set({ sort: e.target.value })}><option value="">Date</option><option value="newest">Newest</option><option value="priority">Priority</option><option value="title">Title</option><option value="customer">Customer</option></SelectField></div>
    </div>
    <Loaded state={state} what="jobs">{({ items, total, page, pageSize }) => <>
      <p role="status" className="mb-2 text-sm text-slate-600">{plural(total, 'job')}{filtered && <button className="link ml-3" onClick={() => set({ q: '', status: '', from: '', to: '', worker: '', archived: '' })}>Clear filters</button>}</p>
      {!items.length ? <div className="card"><EmptyState icon={ClipboardList} title={filtered ? 'No jobs match these filters' : 'No open jobs'} action={manager && !filtered && <Link className="button" to="/app/jobs/new">Create a job</Link>}>{filtered ? 'Try a different search, or clear the filters.' : manager ? 'Add a customer and what they need. You can schedule it now or later.' : 'When someone assigns you to a job, it shows up here.'}</EmptyState></div> : <>
        <div className="card hidden overflow-x-auto lg:block"><table className="table"><thead><tr><th>Job</th><th>Customer</th><th>Scheduled</th><th className="hidden lg:table-cell">Assigned to</th><th>Status</th></tr></thead><tbody>{items.map(j => <tr key={j.id}>
          <td><Link to={`/app/jobs/${j.id}`} className="font-semibold py-0.5 underline-offset-4 hover:underline">{j.title}</Link><span className="mt-1 flex flex-wrap items-center gap-2 text-slate-600">{jobNumber(j.number)}{j.category && <span>{j.category}</span>}<SampleTag show={j.sample} /></span></td>
          <td>{j.customer_name}<span className="block text-slate-600">{j.address}</span></td><td className="whitespace-nowrap">{when(j)}</td><td className="hidden lg:table-cell">{j.assignees ?? <span className="text-slate-600">Nobody yet</span>}</td><td><span className="flex flex-wrap gap-1.5"><StatusTag status={j.status} /><PriorityTag priority={j.priority} /></span></td></tr>)}</tbody></table></div>
        <ul className="space-y-3 lg:hidden">{items.map(j => <li key={j.id}><Link to={`/app/jobs/${j.id}`} className="card block p-4 text-sm"><span className="block text-base font-semibold">{j.title}</span><span className="mt-0.5 block text-slate-600">{jobNumber(j.number)}, {j.customer_name}</span><span className="mt-2 block font-medium">{when(j)}</span>{j.address && <span className="block text-slate-600">{j.address}</span>}<span className="mt-3 flex flex-wrap gap-1.5"><StatusTag status={j.status} /><PriorityTag priority={j.priority} /><SampleTag show={j.sample} /></span></Link></li>)}</ul></>}
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>}</Loaded>
  </>;
}
