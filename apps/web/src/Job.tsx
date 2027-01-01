import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useParams, useSearchParams } from 'react-router-dom';
import { Archive, ArchiveRestore, FileText, Mail, MapPin, Package, Pencil, Phone, StickyNote, Trash2, UsersRound } from 'lucide-react';
import { FIELD_STATUSES, JOB_STATUSES, jobNumber, type InvoiceRow, type JobDetail, type JobProfit, type JobStatus, type Material, type ProfitGap } from '@tradegrid/shared';
import { useBusiness, useMoney } from './business';
import { ActivityList } from './Dashboard';
import { JobPhotos } from './Photos';
import { COST_LABEL, clock, dayAndTime, exact, hoursLabel, initials, money, STATUS_LABEL, toCents } from './format';
import { api, useAction, useApi } from './session';
import { Avatar, ConfirmDialog, Dialog, EmptyState, FormError, InvoiceTag, Loaded, PageHeader, Panel, PriorityTag, SampleTag, StatusTag, TextArea, TextField, toast } from './ui';

export default function Job() {
  const { path } = useBusiness();
  const { jobId } = useParams();
  const state = useApi<JobDetail>(path(`/jobs/${jobId}`));
  return <Loaded state={state} what="this job">{data => <JobPage key={data.job.id} data={data} reload={state.reload} />}</Loaded>;
}
type Props = { data: JobDetail; reload: () => void };
const TABS = [['overview', 'Overview'], ['materials', 'Materials'], ['team', 'Team'], ['photos', 'Photos'], ['notes', 'Notes'], ['costs', 'Costs'], ['activity', 'Activity']] as const;

function JobPage({ data, reload }: Props) {
  const { manager, owner, timezone, path } = useBusiness();
  const [params, setParams] = useSearchParams();
  const [archiving, setArchiving] = useState(false);
  const { busy, error, run } = useAction();
  const { job } = data;
  const tabs = TABS.filter(([id]) => id !== 'costs' || owner);
  const tab = tabs.find(([id]) => id === params.get('tab'))?.[0] ?? 'overview';
  const url = path(`/jobs/${job.id}`);
  const archive = () => void run(async () => { await api(`${url}/archive`, { archived: !job.archived_at }); toast(job.archived_at ? 'Job restored' : 'Job archived'); setArchiving(false); reload(); });
  const body: Record<string, ReactNode> = { overview: <OverviewTab data={data} />, materials: <Materials data={data} reload={reload} />, team: <Team data={data} />, photos: <JobPhotos job={job} />, notes: <Notes data={data} reload={reload} />, costs: <Costs data={data} />, activity: <div className="card"><ActivityList items={data.activity} /></div> };
  return <>
    <PageHeader title={job.title} intro={<><span className="flex flex-wrap items-center gap-2"><span>{jobNumber(job.number)}, {manager ? <Link className="underline underline-offset-4" to={`/app/customers/${job.customer_id}`}>{job.customer_name}</Link> : job.customer_name}</span><StatusTag status={job.status} /><PriorityTag priority={job.priority} /><SampleTag show={job.sample} /></span><span className="mt-1 block font-medium text-midnight">{job.scheduled_start ? dayAndTime(job.scheduled_start, timezone) : 'Not scheduled'}</span></>}>
      <StatusPicker data={data} reload={reload} />
      {owner && job.status !== 'cancelled' && <Link className="button" to={`/app/invoices/new?job=${job.id}`}><FileText size={16} aria-hidden />Create invoice</Link>}
      {manager && <><Link className="button-quiet" to="edit"><Pencil size={16} aria-hidden />Edit</Link><button type="button" className="button-quiet" onClick={() => setArchiving(true)}>{job.archived_at ? <><ArchiveRestore size={16} aria-hidden />Restore</> : <><Archive size={16} aria-hidden />Archive</>}</button></>}
    </PageHeader>
    {job.archived_at && <p className="notice mb-4">This job is archived. It is hidden from lists, the calendar and the dashboard.</p>}
    <div role="tablist" aria-label="Job details" className="mb-5 flex overflow-x-auto border-b border-slate-300" onKeyDown={e => {
      const step = { ArrowRight: 1, ArrowLeft: -1 }[e.key];
      if (!step) return;
      const next = tabs[(tabs.findIndex(([id]) => id === tab) + step + tabs.length) % tabs.length]![0];
      setParams({ tab: next }, { replace: true });
      document.getElementById(`tab-${next}`)?.focus();
    }}>{tabs.map(([id, label]) => <button key={id} id={`tab-${id}`} type="button" role="tab" aria-selected={tab === id} aria-controls="tab-panel" tabIndex={tab === id ? 0 : -1} className={`flex min-h-11 shrink-0 cursor-pointer items-center gap-2 px-4 text-sm focus-visible:-outline-offset-3 ${tab === id ? 'font-semibold shadow-[inset_0_-3px_0_var(--color-emerald-brand)]' : 'text-slate-600 hover:text-midnight'}`} onClick={() => setParams({ tab: id }, { replace: true })}>{label}</button>)}</div>
    <div role="tabpanel" id="tab-panel" aria-labelledby={`tab-${tab}`}>{body[tab]}</div>
    {archiving && <ConfirmDialog title={job.archived_at ? 'Restore this job?' : 'Archive this job?'} action={job.archived_at ? 'Restore job' : 'Archive job'} busy={busy} error={error} onConfirm={archive} onClose={() => setArchiving(false)}><p>{job.archived_at ? 'It returns to your lists and calendar with its history.' : 'It disappears from lists, the calendar and the dashboard. Nothing is deleted, and you can restore it from Jobs, Archived.'}</p></ConfirmDialog>}
  </>;
}

function StatusPicker({ data: { job }, reload }: Props) {
  const { manager, path } = useBusiness();
  const { busy, error, run } = useAction();
  const [cancelling, setCancelling] = useState(false);
  const options = manager ? JOB_STATUSES : JOB_STATUSES.filter(s => s === job.status || FIELD_STATUSES.includes(s));
  const change = (status: JobStatus) => void run(async () => { await api(path(`/jobs/${job.id}/status`), { status }); toast(`Marked ${STATUS_LABEL[status].toLowerCase()}`); setCancelling(false); reload(); });
  return <div><select aria-label="Job status" className="input cursor-pointer font-semibold" value={job.status} disabled={busy} onChange={e => { const next = e.target.value as JobStatus; if (next === 'cancelled') setCancelling(true); else change(next); }}>{options.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</select>
    {error && !cancelling && <p role="alert" className="mt-1 max-w-56 text-sm text-red-800">{error.message}</p>}
    {cancelling && <ConfirmDialog title="Cancel this job?" action="Cancel job" danger busy={busy} error={error} onConfirm={() => change('cancelled')} onClose={() => setCancelling(false)}><p>It leaves the schedule but stays in your records. You can change the status again later.</p></ConfirmDialog>}</div>;
}

function Progress({ job }: { job: JobDetail['job'] }) {
  const { estimated_labor_minutes: planned, total_labor_minutes: done } = job;
  return <><dl className="grid grid-cols-2 gap-4 text-sm"><div><dt className="text-slate-600">Estimated labour</dt><dd className="mt-0.5 font-semibold">{hoursLabel(planned)}</dd></div><div><dt className="text-slate-600">Actual labour</dt><dd className="mt-0.5 font-semibold">{hoursLabel(done)}</dd></div></dl>
    {!!planned && <><div aria-hidden className="mt-4 h-2 overflow-hidden rounded-full bg-slate-200"><div className={`h-full ${done > planned ? 'bg-expense' : 'bg-emerald-brand'}`} style={{ width: `${Math.min(done / planned * 100, 100)}%` }} /></div><p className="mt-2 text-sm text-slate-600">{done > planned ? `${hoursLabel(done - planned)} over the estimate` : `${Math.round(done / planned * 100)}% of the estimated hours used`}</p></>}</>;
}
function OverviewTab({ data: { job, team } }: { data: JobDetail }) {
  const { timezone } = useBusiness();
  return <div className="grid items-start gap-5 lg:grid-cols-3">
    <Panel title="Description" className="lg:col-span-2"><p className="text-sm whitespace-pre-wrap">{job.description ?? 'No description yet.'}</p><dl className="mt-5 grid grid-cols-2 gap-4 border-t border-slate-100 pt-4 text-sm sm:grid-cols-4">{[['Category', job.category ?? 'Not set'], ['Created', dayAndTime(job.created_at, timezone)], ['Last change', dayAndTime(job.updated_at, timezone)], ['Assigned to', team.map(m => m.name).join(', ') || 'Nobody yet']].map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}</dl></Panel>
    <Panel title="Customer"><ul className="space-y-3 text-sm"><li className="font-semibold">{job.customer_name}</li>{job.customer_phone && <li className="flex gap-3"><Phone size={16} aria-hidden className="mt-0.5 shrink-0" /><a className="link" href={`tel:${job.customer_phone}`}>{job.customer_phone}</a></li>}{job.customer_email && <li className="flex gap-3"><Mail size={16} aria-hidden className="mt-0.5 shrink-0" /><a className="link min-w-0 break-words" href={`mailto:${job.customer_email}`}>{job.customer_email}</a></li>}<li className="flex gap-3"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0" />{job.address ?? 'No address yet'}</li></ul></Panel>
    <Panel title="Appointment"><p className="text-sm">{job.scheduled_start ? <><strong className="block">{dayAndTime(job.scheduled_start, timezone)}</strong>{job.scheduled_end && `Until ${clock(job.scheduled_end, timezone)}`}</> : 'Not scheduled yet. Edit the job to choose a date.'}</p></Panel>
    <Panel title="Progress" className="lg:col-span-2"><Progress job={job} /></Panel>
  </div>;
}

function Materials({ data, reload }: Props) {
  const { owner, manager, path } = useBusiness();
  const [editing, setEditing] = useState<Material | 'new' | null>(null);
  const [removing, setRemoving] = useState<Material | null>(null);
  const { busy, error, run } = useAction();
  const { materials, job } = data;
  const remove = (m: Material) => void run(async () => { await api(path(`/jobs/${job.id}/materials/${m.id}`), {}, 'DELETE'); toast('Material removed'); setRemoving(null); reload(); });
  const { show, total } = useMoney(materials);
  const wide = owner ? 'hidden sm:table-cell' : ''; // on a phone the owner reads quantity and unit cost under the name, so the buttons stay in reach
  return <Panel title="Materials" flush action={<button type="button" className="button-quiet" onClick={() => setEditing('new')}>Add material</button>}>
    {!materials.length ? <EmptyState icon={Package} title="No materials listed">Add what this job needs, or what was used.</EmptyState>
      : <div className="overflow-x-auto"><table className="table"><thead><tr><th>Material</th><th className={`num ${wide}`}>Quantity</th>{owner && <><th className={`num ${wide}`}>Unit cost</th><th className="num">Total</th></>}<th><span className="sr-only">Actions</span></th></tr></thead><tbody>{materials.map(m => <tr key={m.id}><td className="font-medium">{m.name}{owner && <span className="block font-normal text-slate-600 sm:hidden">{m.quantity}{m.unit_cents != null && ` × ${show(m.unit_cents, m.currency)}`}</span>}{m.sell_cents != null && <span className="block font-normal text-slate-600">Customer pays {show(m.sell_cents, m.currency)} each</span>}</td><td className={`num ${wide}`}>{m.quantity}</td>{owner && <><td className={`num ${wide}`}>{m.unit_cents == null ? 'Not set' : show(m.unit_cents, m.currency)}</td><td className="num">{show(m.amount_cents!, m.currency)}</td></>}
        <td><div className="-my-2 flex justify-end"><button type="button" className="icon-button" aria-label={`Edit ${m.name}`} onClick={() => setEditing(m)}><Pencil size={16} aria-hidden /></button>{manager && <button type="button" className="icon-button" aria-label={`Remove ${m.name}`} onClick={() => setRemoving(m)}><Trash2 size={16} aria-hidden /></button>}</div></td></tr>)}</tbody>
        {owner && <tfoot><tr><td className="font-semibold">Total materials</td><td colSpan={2} className={wide} /><td className="num font-semibold">{total}</td><td /></tr></tfoot>}</table></div>}
    {!owner && <p className="px-5 py-3 text-sm text-slate-600">Prices are visible only to the owner.</p>}
    {editing && <MaterialDialog jobId={job.id} material={editing === 'new' ? null : editing} onClose={() => setEditing(null)} onSaved={() => { setEditing(null); reload(); }} />}
    {removing && <ConfirmDialog title="Remove this material?" action="Remove material" danger busy={busy} error={error} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)}><p>{removing.name} and its cost will be deleted from this job.</p></ConfirmDialog>}
  </Panel>;
}
function MaterialDialog({ jobId, material, onClose, onSaved }: { jobId: string; material: Material | null; onClose: () => void; onSaved: () => void }) {
  const { owner, currency, path } = useBusiness();
  const [name, setName] = useState(material?.name ?? '');
  const [quantity, setQuantity] = useState(String(material?.quantity ?? 1));
  const [unit, setUnit] = useState(material?.unit_cents == null ? '' : (material.unit_cents / 100).toFixed(2));
  const [sell, setSell] = useState(material?.sell_cents == null ? '' : (material.sell_cents / 100).toFixed(2));
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const cents = (text: string, field: string) => { const n = text.trim() ? toCents(text) : null; if (text.trim() && n === null) throw Object.assign(new Error('Enter an amount such as 12.50'), { field }); return n; };
    const [unitCents, sellCents] = [cents(unit, 'unitCents'), cents(sell, 'sellCents')];
    await api(path(`/jobs/${jobId}/materials${material ? `/${material.id}` : ''}`), { name, quantity: Number(quantity), ...(owner ? { unitCents, sellCents } : {}) }, material ? 'PUT' : 'POST');
    toast(material ? 'Material saved' : 'Material added');
    onSaved();
  }); };
  const at = (f: string) => error?.field === f && error.message;
  return <Dialog title={material ? 'Edit material' : 'Add material'} onClose={onClose}><form noValidate className="mt-3 space-y-4" onSubmit={submit}><TextField label="Material" value={name} maxLength={120} error={at('name')} onChange={e => setName(e.target.value)} />
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Quantity" type="number" min={0} step="any" inputMode="decimal" value={quantity} error={at('quantity')} onChange={e => setQuantity(e.target.value)} />{owner && <TextField label={`Unit cost (${material?.currency ?? currency})`} optional inputMode="decimal" value={unit} error={at('unitCents')} onChange={e => setUnit(e.target.value)} />}{owner && <TextField label={`Customer price each (${material?.currency ?? currency})`} optional hint="Goes on the invoice. Before tax." inputMode="decimal" value={sell} error={at('sellCents')} onChange={e => setSell(e.target.value)} />}</div>
    <FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : material ? 'Save changes' : 'Add material'}</button></form></Dialog>;
}

const Team = ({ data }: { data: JobDetail }) => { const { manager } = useBusiness(); return <Panel title="Assigned to this job" flush action={manager && <Link className="button-quiet" to="edit">Change team</Link>}>{data.team.length ? <ul className="divide-y divide-slate-100">{data.team.map(m => <li key={m.id} className="flex items-center gap-3 px-5 py-3 text-sm"><Avatar text={initials(m.name)} /><span className="flex-1 font-medium">{m.name}</span><span className="text-slate-600 capitalize">{m.role}</span></li>)}</ul> : <EmptyState icon={UsersRound} title="Nobody is assigned yet">Assigned people see this job in their own list.</EmptyState>}</Panel>; };

function Notes({ data: { notes, job }, reload }: Props) {
  const { path, timezone } = useBusiness();
  const [body, setBody] = useState('');
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(path(`/jobs/${job.id}/notes`), { body }); setBody(''); toast('Note added'); reload(); }); };
  return <Panel title="Internal notes" flush><form noValidate className="space-y-3 px-5 pb-5" onSubmit={submit}><TextArea label="Add a note" hint="Seen by your team, never by the customer." maxLength={4000} value={body} onChange={e => setBody(e.target.value)} /><FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Add note'}</button></form>
    {notes.length ? <ul className="divide-y divide-slate-100 border-t border-slate-100">{notes.map(n => <li key={n.id} className="px-5 py-3 text-sm"><p className="break-words whitespace-pre-wrap">{n.body}</p><p className="mt-1 text-xs text-slate-600">{n.author}, {dayAndTime(n.created_at, timezone)}</p></li>)}</ul> : <div className="border-t border-slate-100"><EmptyState icon={StickyNote} title="No notes yet" /></div>}</Panel>;
}

const NO_COST = {
  no_hours: 'Enter the actual labour hours on the job to see what they cost.', nobody: 'Assign the people who did the work to see what it cost.',
  missing_rate: 'Someone assigned has no hourly pay for that day, so the cost is unknown. Set it on their Team page.', currencies: 'The people assigned are paid in different currencies, so no total can be given.',
};
function LabourCostPanel({ data: { job, labour } }: { data: JobDetail }) {
  const { currency } = useBusiness();
  if (!labour) return null;
  const show = (cents: number, code: string) => `${money(cents, code)}${code === currency ? '' : ` ${code}`}`;
  const exact = labour.known && labour.low_cents === labour.high_cents;
  return <Panel title="Labour" action={<Link className="button-quiet" to="edit">Change hours</Link>}><Progress job={job} />
    <div className="mt-4 border-t border-slate-100 pt-4 text-sm"><p className="text-slate-600">Wages for the actual hours</p>
      {labour.known ? <><p className="mt-0.5 text-xl font-bold">{exact ? show(labour.low_cents, labour.currency) : `${show(labour.low_cents, labour.currency)} to ${show(labour.high_cents, labour.currency)}`}</p>
        <p className="mt-1 text-slate-600">{exact ? 'Everyone assigned earns the same hourly rate.' : 'The people assigned earn different rates, and the hours are one total for the job, so the exact cost depends on who worked longest.'} Taxes and overtime are not included.</p></> : <p className="mt-0.5">{NO_COST[labour.reason]}</p>}
      <p className="mt-2 text-slate-600">This is not part of the job costs. Once you know what you paid, add it as a labour expense.</p></div></Panel>;
}
function Costs({ data }: { data: JobDetail }) {
  const costs = data.costs ?? [];
  const { show, total } = useMoney(costs);
  const totals = Object.entries(COST_LABEL).map(([id, label]) => ({ label, items: costs.filter(k => k.category === id) })).filter(t => t.items.length);
  return <div className="grid items-start gap-5 lg:grid-cols-2"><ProfitPanel job={data.job} /><Panel title="Job costs" flush action={<Link className="button-quiet" to={`/app/expenses?add=1&job=${data.job.id}`}>Add expense</Link>}>{!totals.length ? <EmptyState icon={Package} title="No costs recorded">Materials with a unit cost and expenses you add are totalled here.</EmptyState>
    : <table className="table"><thead><tr><th>Cost</th><th className="num">Amount</th></tr></thead><tbody>{totals.flatMap(t => t.items.map(k => <tr key={k.id}><td><span className="font-medium">{k.description ?? t.label}</span><span className="block text-slate-600">{[t.label, k.supplier].filter(Boolean).join(', ')}</span></td><td className="num">{k.unpriced ? <span className="text-red-800">No price</span> : show(k.amount_cents, k.currency)}</td></tr>))}</tbody><tfoot><tr><td className="font-semibold">Total</td><td className="num font-semibold">{total}</td></tr></tfoot></table>}
    <p className="px-5 py-3 text-sm text-slate-600">Only you, the owner, can see costs.</p></Panel><LabourCostPanel data={data} /></div>;
}

const GAPS: Record<ProfitGap, string> = {
  not_invoiced: 'No invoice has been marked as sent, so there is no revenue yet.', unpriced_materials: 'Some materials have no price. Add what they cost on the Materials tab.', no_hours: 'No labour hours are entered.', nobody: 'Nobody is assigned, so the labour cost is unknown.',
  missing_rate: 'An hourly pay rate is missing, so the labour cost is unknown.', currencies: 'Some amounts are in another currency, and TradeGrid does not convert them.',
};
function ProfitPanel({ job }: { job: JobDetail['job'] }) {
  const { path } = useBusiness();
  const state = useApi<JobProfit & { invoices: InvoiceRow[] }>(path(`/jobs/${job.id}/profit`));
  return <Panel title="Profitability" className="lg:col-span-2"><Loaded state={state} what="the profit">{p => {
    const show = (cents: number) => exact(cents, p.currency);
    const less = (cents: number) => (cents ? `−${show(cents)}` : show(0));
    const range = (low: string, high: string) => (low === high ? low : `${low} to ${high}`);
    const rows: [string, string, string?][] = [
      ['Revenue', show(p.revenue_cents), 'Invoiced, before tax'], ['Materials', less(p.materials_cents), p.unpriced ? `${p.unpriced} without a price` : undefined],
      ['Labour', p.labour ? range(less(p.labour.low_cents), less(p.labour.high_cents)) : 'Unknown', p.labour && (p.labour.source === 'recorded' ? 'What you recorded as paid' : 'Estimated from hours and hourly pay')] as [string, string, string?], ['Other expenses', less(p.other_cents)],
    ];
    return <div className="grid gap-6 md:grid-cols-2"><div><h3 className="text-sm font-semibold">Estimated profit</h3>{p.profit ? <><p className={`mt-1 text-2xl font-bold ${p.profit.high_cents < 0 ? 'text-red-800' : ''}`}>{range(show(p.profit.low_cents), show(p.profit.high_cents))}</p>{p.profit.low_margin !== null && <p className="text-sm text-slate-600">{range(`${p.profit.low_margin}%`, `${p.profit.high_margin}%`)} of revenue</p>}{job.status !== 'completed' && <p className="mt-1 text-sm text-slate-600">The job is not completed, so more costs may come.</p>}</>
        : <><p className="mt-1 font-semibold">Cannot be worked out yet</p><ul className="mt-1 list-disc space-y-1 pl-5 text-sm">{p.gaps.map(g => <li key={g}>{GAPS[g]}</li>)}</ul></>}
        <dl className="mt-4 space-y-2 border-t border-slate-200 pt-3 text-sm">{rows.map(([label, value, note]) => <div key={label} className="flex justify-between gap-4"><dt>{label}{note && <span className="block text-slate-600">{note}</span>}</dt><dd className="shrink-0 text-right tabular-nums">{value}</dd></div>)}</dl></div>
      <div><h3 className="text-sm font-semibold">Cash</h3><dl className="mt-2 space-y-2 text-sm">{([['Invoiced, tax included', show(p.invoiced_cents)], ['Payments received', show(p.received_cents)], ['Still owed', show(p.outstanding_cents)]] as const).map(([k, v]) => <div key={k} className="flex justify-between gap-4"><dt>{k}</dt><dd className="font-semibold tabular-nums">{v}</dd></div>)}</dl>
        <h3 className="mt-5 text-sm font-semibold">Invoices for this job</h3>{p.invoices.length ? <ul className="mt-2 space-y-2 text-sm">{p.invoices.map(i => <li key={i.id} className="flex items-center gap-3"><Link className="link" to={`/app/invoices/${i.id}`}>{i.number}</Link><InvoiceTag state={i.state} /><span className="ml-auto tabular-nums">{exact(i.total_cents, i.currency)}</span></li>)}</ul> : <p className="mt-1 text-sm text-slate-600">None yet.</p>}</div></div>;
  }}</Loaded></Panel>;
}
