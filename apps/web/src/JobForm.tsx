import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { JOB_PRIORITIES, JOB_STATUSES, localDate, localTime, parseTime, type Address, type CustomerDetail, type CustomerRow, type JobDetail, type JobInput, type Page, type RequestRow, type TeamMember } from '@tradegrid/shared';
import { useBusiness } from './business';
import { AddressFields, addressText, CustomerFields, fieldError, NEW_CUSTOMER, NO_ADDRESS, toCustomer, type CustomerDraft } from './Customers';
import { PRIORITY_LABEL, STATUS_LABEL } from './format';
import { api, useAction, useApi, useSettled } from './session';
import { FormError, Loaded, PageHeader, Segments, SelectField, TextArea, TextField, toast } from './ui';

type Draft = Omit<JobInput, 'newCustomer' | 'newAddress' | 'estimatedHours' | 'actualHours' | 'date' | 'time'> & { isNew: boolean; newCustomer: CustomerDraft; newAddress: Address; estimatedHours: string; actualHours: string; date: string; time: string };

export default function JobForm() {
  const { path, timezone } = useBusiness();
  const { jobId } = useParams();
  const [params] = useSearchParams();
  if (jobId) return <EditJob url={path(`/jobs/${jobId}`)} />;
  const request = params.get('request');
  if (request) return <FromRequest url={path(`/requests/${request}`)} />;
  const customerId = params.get('customer');
  return <Editor timezone={timezone} initial={{ title: '', isNew: false, customerId, newCustomer: NEW_CUSTOMER, addressId: null, newAddress: NO_ADDRESS, category: '', description: '', date: params.get('date') ?? '', time: '', durationMinutes: 60, priority: 'normal', status: params.get('date') ? 'scheduled' : 'new_request', estimatedHours: '', actualHours: '', assignees: [] }} />;
}
/** The request fills in the form. Only saving it makes a job. */
function FromRequest({ url }: { url: string }) {
  const { timezone } = useBusiness();
  const state = useApi<RequestRow>(url);
  return <Loaded state={state} what="the request">{r => {
    const { details: d } = r;
    if (r.status !== 'needs_review') return <><PageHeader title="New job" /><p className="notice">This request was already decided. {r.job_id && <Link className="link" to={`/app/jobs/${r.job_id}`}>Open its job</Link>}</p></>;
    return <Editor requestId={r.id} timezone={timezone} initial={{ title: (d.service ?? d.summary).slice(0, 120), isNew: !r.match, customerId: r.match?.id ?? null, newCustomer: { ...NEW_CUSTOMER, name: d.name, phone: d.phone, email: d.email, address: d.address ?? NO_ADDRESS }, addressId: null, newAddress: NO_ADDRESS, category: (d.service ?? '').slice(0, 60), description: r.description,
      date: d.preferred?.date ?? '', time: d.preferred?.time ?? '', durationMinutes: 60, priority: d.urgency === 'normal' ? 'normal' : 'urgent', status: d.preferred ? 'scheduled' : 'new_request', estimatedHours: '', actualHours: '', assignees: [] }}
      notice={<div className={`mb-4 ${d.advice ? 'notice-error' : 'notice'}`}><p>{d.advice ? <><strong>{d.hazard}.</strong> Make sure everyone is safe and emergency services are involved before you send anyone.</> : <>Filled in from a request by {d.name}. Check it, then create the job.{d.preferred && ' The time was asked for, not promised.'}</>}</p></div>} />;
  }}</Loaded>;
}
function EditJob({ url }: { url: string }) {
  const { timezone } = useBusiness();
  const state = useApi<JobDetail>(url);
  return <Loaded state={state} what="this job">{({ job: j, team }) => {
    const start = j.scheduled_start && parseTime(j.scheduled_start);
    return <Editor key={j.id} id={j.id} version={j.version} timezone={timezone} initial={{ title: j.title, isNew: false, customerId: j.customer_id, newCustomer: NEW_CUSTOMER, addressId: j.address_id, newAddress: NO_ADDRESS, category: j.category ?? '', description: j.description ?? '',
      date: start ? localDate(start, timezone) : '', time: start ? localTime(start, timezone) : '', durationMinutes: start && j.scheduled_end ? Math.round((parseTime(j.scheduled_end) - start) / 60_000) : 60,
      priority: j.priority, status: j.status, estimatedHours: j.estimated_labor_minutes === null ? '' : String(+(j.estimated_labor_minutes / 60).toFixed(2)), actualHours: String(+(j.total_labor_minutes / 60).toFixed(2)), assignees: team.map(m => m.id) }} />;
  }}</Loaded>;
}

const Section = ({ title, children }: { title: string; children: ReactNode }) => <fieldset className="card min-w-0 space-y-4 p-5"><legend className="float-left mb-3 w-full font-semibold">{title}</legend><div className="clear-both space-y-4">{children}</div></fieldset>;
const DURATIONS = [30, 60, 90, 120, 180, 240, 360, 480];
const durationLabel = (m: number) => (m < 60 ? `${m} minutes` : `${+(m / 60).toFixed(2)} hour${m === 60 ? '' : 's'}`);
const CATEGORIES = ['Service call', 'Repair', 'Installation', 'Inspection', 'Maintenance', 'Quote visit'];

function Editor({ id, requestId, notice, version, initial, timezone }: { id?: string; requestId?: string; notice?: ReactNode; version?: number; initial: Draft; timezone: string }) {
  const { path } = useBusiness();
  const navigate = useNavigate();
  const [d, setDraft] = useState(initial);
  const { busy, error, run } = useAction();
  const team = useApi<TeamMember[]>(path('/team'));
  const set = (changes: Partial<Draft>) => setDraft(old => ({ ...old, ...changes }));
  const at = (name: string) => fieldError(error, name);
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const { isNew, newCustomer, newAddress, ...rest } = d;
    const body: JobInput = { ...rest, customerId: isNew ? null : d.customerId, newCustomer: isNew ? toCustomer(newCustomer) : null, addressId: isNew || d.addressId === 'new' ? null : d.addressId, newAddress: !isNew && d.addressId === 'new' ? newAddress : null,
      date: d.date || null, time: d.time || null, estimatedHours: d.estimatedHours === '' ? null : Number(d.estimatedHours), actualHours: Number(d.actualHours || 0) };
    const saved = await api<{ id: string }>(path(id ? `/jobs/${id}` : requestId ? `/requests/${requestId}/convert` : '/jobs'), { ...body, version }, id ? 'PUT' : 'POST');
    toast(id ? 'Job saved' : 'Job created');
    navigate(`/app/jobs/${saved.id}`, { replace: true });
  }); };
  return <form noValidate onSubmit={submit} className="max-w-3xl"><PageHeader title={id ? 'Edit job' : 'New job'} />{notice}
    <div className="space-y-4">
      <Section title="What needs doing">
        <TextField label="Job title" required maxLength={120} placeholder="Kitchen faucet replacement" value={d.title} error={at('title')} onChange={e => set({ title: e.target.value })} />
        <TextArea label="Description" optional maxLength={4000} value={d.description} error={at('description')} onChange={e => set({ description: e.target.value })} />
        <div className="grid gap-4 sm:grid-cols-2"><TextField label="Category" optional maxLength={60} list="categories" value={d.category} error={at('category')} onChange={e => set({ category: e.target.value })} /><datalist id="categories">{CATEGORIES.map(c => <option key={c} value={c} />)}</datalist>
          <SelectField label="Priority" value={d.priority} onChange={e => set({ priority: e.target.value as Draft['priority'] })}>{JOB_PRIORITIES.map(p => <option key={p} value={p}>{PRIORITY_LABEL[p]}</option>)}</SelectField></div>
      </Section>
      <Section title="Customer and address">
        {!id && <Segments label="Saved or new customer" value={d.isNew ? 'new' : 'saved'} options={[['saved', 'Saved customer'], ['new', 'New customer']] as const} onChange={v => set({ isNew: v === 'new' })} />}
        {d.isNew ? <CustomerFields prefix="newCustomer." value={d.newCustomer} onChange={newCustomer => set({ newCustomer })} error={error} />
          : <><CustomerPicker value={d.customerId} error={at('customerId')} onChange={customerId => set({ customerId, addressId: null })} />
            {d.customerId && <AddressPicker key={d.customerId} customerId={d.customerId} value={d.addressId} fresh={!id} error={at('addressId')} onChange={addressId => set({ addressId })} />}
            {d.addressId === 'new' && <AddressFields prefix="newAddress" value={d.newAddress} onChange={newAddress => set({ newAddress })} error={error} />}</>}
      </Section>
      <Section title="Schedule">
        <div className="grid gap-4 sm:grid-cols-3"><TextField label="Date" optional={d.status !== 'scheduled'} type="date" value={d.date} error={at('date')} onChange={e => set({ date: e.target.value, ...(e.target.value && d.status === 'new_request' ? { status: 'scheduled' as const } : {}) })} /><TextField label="Start time" optional={!d.date} type="time" value={d.time} error={at('time')} onChange={e => set({ time: e.target.value })} />
          <SelectField label="Length of visit" value={d.durationMinutes} error={at('durationMinutes')} onChange={e => set({ durationMinutes: Number(e.target.value) })}>{[...new Set([...DURATIONS, d.durationMinutes])].sort((a, b) => a - b).map(m => <option key={m} value={m}>{durationLabel(m)}</option>)}</SelectField></div>
        <p className="text-sm text-slate-600">Times are in your business time zone, {timezone.replaceAll('_', ' ')}.</p>
        <SelectField label="Status" value={d.status} error={at('status')} onChange={e => set({ status: e.target.value as Draft['status'] })}>{JOB_STATUSES.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</SelectField>
      </Section>
      <Section title="Team and labour">
        {team.data && <div role="group" aria-label="Assigned to" className="grid gap-2 sm:grid-cols-2">{team.data.map(m => <label key={m.id} className="flex min-h-10 cursor-pointer items-center gap-3 rounded-md border border-slate-300 px-3 text-sm has-checked:border-emerald-brand has-checked:bg-emerald-brand/10"><input type="checkbox" className="size-4 accent-emerald-brand" checked={d.assignees.includes(m.id)} onChange={e => set({ assignees: e.target.checked ? [...d.assignees, m.id] : d.assignees.filter(a => a !== m.id) })} /><span className="flex-1">{m.name}</span><span className="text-slate-600 capitalize">{m.role}</span></label>)}</div>}
        <FormError error={at('assignees') ? error : team.error} />
        <div className="grid gap-4 sm:grid-cols-2"><TextField label="Estimated labour hours" optional type="number" min={0} step={0.25} inputMode="decimal" value={d.estimatedHours} error={at('estimatedHours')} onChange={e => set({ estimatedHours: e.target.value })} /><TextField label="Actual labour hours" optional type="number" min={0} step={0.25} inputMode="decimal" hint="Total for the whole job, not a timesheet." value={d.actualHours} error={at('actualHours')} onChange={e => set({ actualHours: e.target.value })} /></div>
      </Section>
      <FormError error={error} />
      <div className="flex gap-2"><button className="button" disabled={busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Create job'}</button><Link className="button-quiet" to={id ? `/app/jobs/${id}` : '/app/jobs'}>Cancel</Link></div>
    </div></form>;
}

function CustomerPicker({ value, error, onChange }: { value: string | null; error: string | false; onChange: (id: string | null) => void }) {
  const { path } = useBusiness();
  const [q, setQ] = useState('');
  const list = useApi<Page<CustomerRow>>(path(`/customers?q=${encodeURIComponent(useSettled(q.trim()))}`));
  const items = list.data?.items ?? [];
  return <div className="grid gap-4 sm:grid-cols-2">
    <TextField label="Find a customer" optional type="search" placeholder="Name, phone or street" value={q} onChange={e => setQ(e.target.value)} hint={list.data && list.data.total > items.length ? `Showing ${items.length} of ${list.data.total}. Search to narrow them down.` : list.data && !items.length ? 'Nobody matches. Choose New customer to add them.' : undefined} />
    <SelectField label="Customer" value={value ?? ''} error={error || list.error?.message} onChange={e => onChange(e.target.value || null)}><option value="">Choose a customer</option>{value && !items.some(c => c.id === value) && <SavedCustomer id={value} />}{items.map(c => <option key={c.id} value={c.id}>{c.name}{c.company_name ? `, ${c.company_name}` : ''}</option>)}</SelectField></div>;
}
function SavedCustomer({ id }: { id: string }) {
  const { path } = useBusiness();
  const { data } = useApi<CustomerDetail>(path(`/customers/${id}`));
  return <option value={id}>{data?.customer.name ?? 'Current customer'}</option>;
}
function AddressPicker({ customerId, value, fresh, error, onChange }: { customerId: string; value: string | null; fresh: boolean; error: string | false; onChange: (id: string | null) => void }) {
  const { path } = useBusiness();
  const [touched, setTouched] = useState(!fresh);
  const { data } = useApi<CustomerDetail>(path(`/customers/${customerId}`));
  // A new job starts at the customer's main address until someone chooses otherwise.
  const main = data?.customer.primary_address_id;
  useEffect(() => { if (!touched && main) onChange(main); }, [touched, main]);
  return <SelectField label="Job address" value={value ?? ''} error={error} onChange={e => { setTouched(true); onChange(e.target.value || null); }}><option value="">No address yet</option>{data?.addresses.map(a => <option key={a.id} value={a.id}>{addressText(a)}</option>)}<option value="new">Add another address…</option></SelectField>;
}
