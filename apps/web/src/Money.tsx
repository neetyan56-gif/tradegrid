import { useState, type FormEvent } from 'react';
import { Link } from 'react-router-dom';
import { FileText, Plus, Receipt, Trash2 } from 'lucide-react';
import { COST_CATEGORIES, jobNumber, type CostCategory, type Expense, type InvoiceRow, type JobRow, type Page } from '@tradegrid/shared';
import { useBusiness, useMoney } from './business';
import { fieldError } from './Customers';
import { COST_LABEL, day, plural, toCents } from './format';
import { useFilters } from './Jobs';
import { api, useAction, useApi, useSettled } from './session';
import { ConfirmDialog, Dialog, EmptyState, FormError, Loaded, PageHeader, Pagination, PreviewTag, SampleTag, SelectField, TextField, toast } from './ui';

const INVOICE_STATUS: Record<string, string> = { draft: 'Draft', issued: 'Sent', partially_paid: 'Partly paid', paid: 'Paid', void: 'Void' };
export function Invoices() {
  const { path, timezone } = useBusiness();
  const { get, set } = useFilters();
  const state = useApi<Page<InvoiceRow>>(path(`/invoices?page=${get('page') || 1}`));
  const { show } = useMoney(state.data?.items ?? []);
  return <>
    <PageHeader title="Invoices" intro="Only you, the owner, can see invoices." />
    <div className="notice mb-5"><p className="flex flex-wrap items-center gap-2"><PreviewTag /><strong>Creating and sending invoices is coming later.</strong></p><p className="mt-1">This page lists invoices already in your records. TradeGrid cannot send an invoice or take a payment yet.</p></div>
    <Loaded state={state} what="invoices">{({ items, total, page, pageSize }) => (!items.length ? <div className="card"><EmptyState icon={FileText} title="No invoices" action={<Link className="button-quiet" to="/app/jobs?status=completed">See completed jobs</Link>}>When invoicing is ready, you will create them from completed jobs.</EmptyState></div> : <>
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>Invoice</th><th className="hidden md:table-cell">Job</th><th className="hidden sm:table-cell">Status</th><th className="num">Total</th><th className="num">Still owed</th></tr></thead><tbody>{items.map(i => <tr key={i.id}><td><span className="font-semibold">{i.number}</span><span className="block text-slate-600">{i.customer_name}, {day(i.created_at, timezone)}</span><span className="sm:hidden">{INVOICE_STATUS[i.status] ?? i.status} </span><SampleTag show={i.sample} /></td><td className="hidden md:table-cell"><Link className="underline-offset-4 hover:underline" to={`/app/jobs/${i.job_id}`}>{i.job_title}</Link></td><td className="hidden sm:table-cell">{INVOICE_STATUS[i.status] ?? i.status}</td><td className="num">{show(i.total_cents, i.currency)}</td><td className="num font-semibold">{i.status === 'void' || i.status === 'draft' ? '' : show(i.total_cents - i.paid_cents, i.currency)}</td></tr>)}</tbody></table></div>
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>)}</Loaded>
  </>;
}

export function Expenses() {
  const { path, timezone } = useBusiness();
  const { get, set } = useFilters();
  const state = useApi<Page<Expense>>(path(`/expenses?page=${get('page') || 1}`));
  const { show } = useMoney(state.data?.items ?? []);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const { busy, error, run } = useAction();
  const remove = (k: Expense) => void run(async () => { await api(path(`/expenses/${k.id}`), {}, 'DELETE'); toast('Expense removed'); setRemoving(null); state.reload(); });
  return <>
    <PageHeader title="Expenses" intro="What your jobs cost you. Only you, the owner, can see this."><button type="button" className="button" onClick={() => set({ add: '1' })}><Plus size={16} aria-hidden />Add expense</button></PageHeader>
    <Loaded state={state} what="expenses">{({ items, total, page, pageSize }) => (!items.length ? <div className="card"><EmptyState icon={Receipt} title="No expenses recorded" action={<button type="button" className="button-quiet" onClick={() => set({ add: '1' })}>Add an expense</button>}>Record mileage, permits and other job costs. Materials are added on the job itself.</EmptyState></div> : <>
      <p className="mb-2 text-sm text-slate-600">{plural(total, 'expense')}</p>
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>Expense</th><th className="hidden sm:table-cell">Job</th><th className="num">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map(k => <tr key={k.id}><td><span className="font-semibold">{k.description ?? COST_LABEL[k.category]}</span><span className="flex flex-wrap items-center gap-2 text-slate-600">{COST_LABEL[k.category]}, {day(k.created_at, timezone)} <SampleTag show={k.sample} /></span><span className="text-slate-600 sm:hidden">{k.job_title}</span></td><td className="hidden sm:table-cell"><Link className="underline-offset-4 hover:underline" to={`/app/jobs/${k.job_id}`}>{k.job_title}</Link></td><td className="num font-semibold">{show(k.amount_cents, k.currency)}</td><td className="w-14"><button type="button" className="icon-button -my-2" aria-label={`Remove ${k.description ?? COST_LABEL[k.category]}`} onClick={() => setRemoving(k)}><Trash2 size={16} aria-hidden /></button></td></tr>)}</tbody></table></div>
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>)}</Loaded>
    {get('add') && <ExpenseDialog job={get('job')} onClose={() => set({ add: '', job: '' })} onSaved={() => { set({ add: '', job: '' }); state.reload(); }} />}
    {removing && <ConfirmDialog title="Remove this expense?" action="Remove expense" danger busy={busy} error={error} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)}><p>{show(removing.amount_cents, removing.currency)} for {removing.description ?? COST_LABEL[removing.category]} will be deleted from {removing.job_title}.</p></ConfirmDialog>}
  </>;
}
function ExpenseDialog({ job, onClose, onSaved }: { job: string; onClose: () => void; onSaved: () => void }) {
  const { path, currency } = useBusiness();
  const [q, setQ] = useState('');
  const jobs = useApi<Page<JobRow>>(path(`/jobs?sort=newest&q=${encodeURIComponent(useSettled(q.trim()))}`));
  const [jobId, setJobId] = useState(job);
  const [category, setCategory] = useState<CostCategory>('mileage');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const amountCents = toCents(amount);
    if (amountCents === null) throw Object.assign(new Error('Enter an amount such as 45.00'), { field: 'amountCents' });
    await api(path('/expenses'), { jobId, category, description, amountCents });
    toast('Expense added');
    onSaved();
  }); };
  const items = jobs.data?.items ?? [];
  return <Dialog title="Add expense" onClose={onClose}><form noValidate className="mt-3 space-y-4" onSubmit={submit}>
    <TextField label="Find a job" optional type="search" value={q} onChange={e => setQ(e.target.value)} />
    <SelectField label="Job" value={jobId} error={fieldError(error, 'jobId')} onChange={e => setJobId(e.target.value)}><option value="">Choose a job</option>{jobId && !items.some(j => j.id === jobId) && <option value={jobId}>Selected job</option>}{items.map(j => <option key={j.id} value={j.id}>{jobNumber(j.number)}, {j.title}</option>)}</SelectField>
    <div className="grid grid-cols-2 gap-4"><SelectField label="Category" value={category} onChange={e => setCategory(e.target.value as CostCategory)}>{COST_CATEGORIES.filter(k => k !== 'material').map(k => <option key={k} value={k}>{COST_LABEL[k]}</option>)}</SelectField><TextField label={`Amount (${currency})`} inputMode="decimal" value={amount} error={fieldError(error, 'amountCents')} onChange={e => setAmount(e.target.value)} /></div>
    <TextField label="Description" optional maxLength={200} value={description} onChange={e => setDescription(e.target.value)} />
    <FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Add expense'}</button></form></Dialog>;
}
