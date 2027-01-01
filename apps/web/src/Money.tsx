import { useState, type FormEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { Download, Paperclip, Pencil, Plus, Receipt, ScanLine, Trash2 } from 'lucide-react';
import { COST_CATEGORIES, INVOICE_STATES, jobNumber, localDate, parseTime, type CostCategory, type Expense, type ExpenseTotal, type InvoiceRow, type JobDetail, type JobRow, type Page, type ReceiptPaper, type ReceiptReading, type ReceiptSetup } from '@tradegrid/shared';
import { useBusiness, useMoney } from './business';
import { pictureFrom } from './cameraStage';
import { fieldError } from './Customers';
import { COST_LABEL, dateLabel, day, exact, INVOICE_LABEL, plural, toCents } from './format';
import { NoInvoices } from './Invoice';
import { SearchBox, useFilters } from './Jobs';
import { api, useAction, useApi, useSettled } from './session';
import { ConfirmDialog, Dialog, EmptyState, FormError, InvoiceTag, Loaded, PageHeader, Pagination, Panel, SampleTag, SelectField, TextField, toast } from './ui';

const ExportLink = ({ what, query }: { what: string; query: string }) => { const { path } = useBusiness(); return <a className="button-quiet" download href={`/api/v1${path(`/exports/${what}?${query}`)}`}><Download size={16} aria-hidden />Export</a>; };

export function Invoices() {
  const { path } = useBusiness();
  const { get, set, params } = useFilters();
  const state = useApi<Page<InvoiceRow>>(path(`/invoices?${params}`));
  const { show } = useMoney(state.data?.items ?? []);
  const filtered = !!(get('q') || get('state'));
  const short = (date: string) => dateLabel(date, { month: 'short', day: 'numeric', year: 'numeric' });
  return <>
    <PageHeader title="Invoices" intro="Only you, the owner, can see invoices. TradeGrid keeps the records; you send them and get paid outside it.">{!!state.data?.total && <ExportLink what="invoices" query={String(params)} />}<Link className="button" to="/app/invoices/new"><Plus size={16} aria-hidden />New invoice</Link></PageHeader>
    <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2"><SearchBox label="Search invoices" value={get('q')} onSearch={q => set({ q })} /><SelectField label="Status" value={get('state')} onChange={e => set({ state: e.target.value })}><option value="">All invoices</option><option value="open">Still owed</option>{INVOICE_STATES.map(s => <option key={s} value={s}>{INVOICE_LABEL[s]}</option>)}</SelectField></div>
    <Loaded state={state} what="invoices">{({ items, total, page, pageSize }) => (!items.length ? <NoInvoices filtered={filtered} /> : <>
      <p role="status" className="mb-2 text-sm text-slate-600">{plural(total, 'invoice')}</p>
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>Invoice</th><th className="hidden md:table-cell">Job</th><th className="hidden lg:table-cell">Due</th><th className="hidden sm:table-cell">Status</th><th className="num">Total</th><th className="num hidden sm:table-cell">Still owed</th></tr></thead><tbody>{items.map(i => { const owed = i.state === 'cancelled' || i.state === 'draft' ? '' : show(i.total_cents - i.paid_cents, i.currency); return <tr key={i.id}><td><Link className="font-semibold py-0.5 underline-offset-4 hover:underline" to={`/app/invoices/${i.id}`}>{i.number}</Link><span className="block text-slate-600">{i.customer_name}, {short(i.issue_date)}</span><span className="mt-1 flex flex-wrap gap-1.5"><span className="sm:hidden"><InvoiceTag state={i.state} /></span><SampleTag show={i.sample} /></span></td><td className="hidden md:table-cell"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/jobs/${i.job_id}`}>{i.job_title}</Link></td><td className="hidden whitespace-nowrap lg:table-cell">{i.due_date ? short(i.due_date) : 'Not set'}</td><td className="hidden sm:table-cell"><InvoiceTag state={i.state} /></td><td className="num">{show(i.total_cents, i.currency)}{owed && i.state !== 'paid' && <span className="block text-slate-600 sm:hidden">{owed} owed</span>}</td><td className="num hidden font-semibold sm:table-cell">{owed}</td></tr>; })}</tbody></table></div>
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>)}</Loaded>
  </>;
}

export function Expenses() {
  const { path, timezone, today } = useBusiness();
  const { get, set, params } = useFilters();
  const query = new URLSearchParams([...params].filter(([k]) => ['q', 'category', 'from', 'to', 'page'].includes(k)));
  const state = useApi<Page<Expense> & { totals: ExpenseTotal[] }>(path(`/expenses?${query}`));
  const { show } = useMoney([...(state.data?.items ?? []), ...(state.data?.totals ?? [])]);
  const [editing, setEditing] = useState<Expense | null>(null);
  const [removing, setRemoving] = useState<Expense | null>(null);
  const { busy, error, run } = useAction();
  const [more, setMore] = useState(false);
  const extra = more ? '' : 'max-sm:hidden';
  const filtered = ['q', 'category', 'from', 'to'].some(get);
  const remove = (k: Expense) => void run(async () => { await api(path(`/expenses/${k.id}`), {}, 'DELETE'); toast('Expense removed'); setRemoving(null); state.reload(); });
  const name = (k: Expense) => k.description ?? COST_LABEL[k.category];
  const closeAdd = () => set({ add: '', job: '' });
  return <>
    <PageHeader title="Expenses" intro="What your jobs cost you, materials included. Only you, the owner, can see this.">{!!state.data?.total && <ExportLink what="expenses" query={String(query)} />}<Link className="button-quiet" to="/app/expenses/scan"><ScanLine size={16} aria-hidden />Scan receipt</Link><button type="button" className="button" onClick={() => set({ add: '1' })}><Plus size={16} aria-hidden />Add expense</button></PageHeader>
    <div className="card mb-4 grid gap-3 p-4 sm:grid-cols-2 lg:grid-cols-4"><SearchBox label="Search expenses" value={get('q')} onSearch={q => set({ q })} />
      <SelectField label="Category" value={get('category')} onChange={e => set({ category: e.target.value })}><option value="">All categories</option>{COST_CATEGORIES.map(k => <option key={k} value={k}>{COST_LABEL[k]}</option>)}</SelectField>
      <button type="button" className="button-quiet sm:hidden" aria-expanded={more} onClick={() => setMore(!more)}>{more ? 'Hide dates' : 'Choose dates'}</button>
      <div className={extra}><TextField label="From" type="date" max={today} value={get('from')} onChange={e => set({ from: e.target.value })} /></div><div className={extra}><TextField label="To" type="date" value={get('to')} onChange={e => set({ to: e.target.value })} /></div></div>
    <Loaded state={state} what="expenses">{({ items, total, page, pageSize, totals }) => (!items.length ? <div className="card"><EmptyState icon={Receipt} title={filtered ? 'No expenses match these filters' : 'No expenses recorded'} action={!filtered && <button type="button" className="button-quiet" onClick={() => set({ add: '1' })}>Add an expense</button>}>{filtered ? 'Try other dates, or another category.' : 'Record fuel, permits, tools and other job costs. A material you price on a job shows up here by itself.'}</EmptyState></div> : <>
      <p role="status" className="mb-2 text-sm text-slate-600">{plural(total, 'expense')}, <strong className="text-midnight">{totals.map(s => show(s.cents, s.currency)).join(' + ')} in total</strong>{totals.some(s => s.tax_cents) && `, of which ${totals.filter(s => s.tax_cents).map(s => show(s.tax_cents, s.currency)).join(' + ')} tax`}{filtered && <button className="link ml-3" onClick={() => set({ q: '', category: '', from: '', to: '' })}>Clear filters</button>}</p>
      <div className="card overflow-x-auto"><table className="table"><thead><tr><th>Expense</th><th className="hidden sm:table-cell">Job</th><th className="num">Amount</th><th><span className="sr-only">Actions</span></th></tr></thead><tbody>{items.map(k => <tr key={k.id}><td><span className="font-semibold break-words">{name(k)}</span><span className="flex flex-wrap items-center gap-x-2 text-slate-600">{[COST_LABEL[k.category], k.supplier, day(k.created_at, timezone)].filter(Boolean).join(', ')} <SampleTag show={k.sample} />{!!k.receipt && <a className="link inline-flex items-center gap-1" target="_blank" rel="noreferrer" href={`/api/v1${path(`/expenses/${k.id}/receipt`)}`}><Paperclip size={14} aria-hidden />Receipt</a>}</span><span className="text-slate-600 sm:hidden">{k.job_title}</span></td><td className="hidden sm:table-cell"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/jobs/${k.job_id}?tab=costs`}>{k.job_title}</Link></td><td className="num font-semibold">{k.unpriced ? <span className="font-normal text-red-800">No price</span> : show(k.amount_cents, k.currency)}</td><td className="w-14"><div className="-my-2 flex justify-end max-sm:flex-col"><button type="button" className="icon-button" aria-label={`Edit ${name(k)}`} onClick={() => setEditing(k)}><Pencil size={16} aria-hidden /></button><button type="button" className="icon-button" aria-label={`Remove ${name(k)}`} onClick={() => setRemoving(k)}><Trash2 size={16} aria-hidden /></button></div></td></tr>)}</tbody></table></div>
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>)}</Loaded>
    {get('add') && <Dialog title="Add expense" onClose={closeAdd}><ExpenseForm start={{ jobId: get('job') }} onSaved={() => { closeAdd(); state.reload(); }} /></Dialog>}
    {editing && <Dialog title="Edit expense" onClose={() => setEditing(null)}><ExpenseForm expense={editing} onSaved={() => { setEditing(null); state.reload(); }} /></Dialog>}
    {removing && <ConfirmDialog title="Remove this expense?" action="Remove expense" danger busy={busy} error={error} onConfirm={() => remove(removing)} onClose={() => setRemoving(null)}><p>{show(removing.amount_cents, removing.currency)} for {name(removing)} will be deleted from {removing.job_title}{removing.category === 'material' && ', and from its list of materials'}{!!removing.receipt && ', together with its receipt'}.</p></ConfirmDialog>}
  </>;
}

export function JobSelect({ value, title, error, onChange }: { value: string; title?: string; error?: string | false | null; onChange: (id: string) => void }) {
  const { path } = useBusiness();
  const [q, setQ] = useState('');
  const jobs = useApi<Page<JobRow>>(path(`/jobs?sort=newest&q=${encodeURIComponent(useSettled(q.trim()))}`));
  const items = jobs.data?.items ?? [];
  return <><TextField label="Find a job" optional type="search" value={q} onChange={e => setQ(e.target.value)} />
    <SelectField label="Job" value={value} error={error || jobs.error?.message} onChange={e => onChange(e.target.value)}><option value="">Choose a job</option>{value && !items.some(j => j.id === value) && <option value={value}>{title ?? 'Selected job'}</option>}{items.map(j => <option key={j.id} value={j.id}>{jobNumber(j.number)}, {j.title}</option>)}</SelectField></>;
}

type Start = { jobId?: string; category?: CostCategory; description?: string; supplier?: string; date?: string; amount?: string; tax?: string };
/** Adds or edits an expense. `reading` marks what a receipt reader filled in, for the owner to check. */
function ExpenseForm({ expense: k, start = {}, reading, paperId, onSaved }: { expense?: Expense; start?: Start; reading?: ReceiptReading; paperId?: string; onSaved: () => void }) {
  const { path, currency: ours, today, timezone } = useBusiness();
  const text = (cents: number | null | undefined) => (cents ? (cents / 100).toFixed(2) : '');
  const date = k ? localDate(parseTime(k.created_at), timezone) : today;
  const [d, setDraft] = useState({ jobId: k?.job_id ?? '', category: k?.category ?? 'fuel' as CostCategory, description: k?.description ?? '', supplier: k?.supplier ?? '', date, amount: text(k?.amount_cents), tax: text(k?.tax_cents), charge: text(k?.category === 'material' ? null : k?.sell_cents), materialId: '', ...start });
  const [file, setFile] = useState<File | null>(null);
  const [saved, setSaved] = useState('');
  const { busy, error, run } = useAction();
  const setup = useApi<ReceiptSetup>(path('/receipts/setup'));
  const currency = k?.currency ?? ours;
  const set = (change: Partial<typeof d>) => setDraft({ ...d, ...change });
  const cents = (value: string, field: string) => (value.trim() ? toCents(value) ?? (() => { throw Object.assign(new Error('Enter an amount such as 45.00'), { field }); })() : null);
  const save = (confirmed: boolean) => void run(async () => {
    let id = saved; // a picture that failed is tried again without adding the expense a second time
    if (!id) {
      const amountCents = cents(d.amount, 'amountCents');
      if (amountCents === null) throw Object.assign(new Error('Enter an amount such as 45.00'), { field: 'amountCents' });
      const body = { jobId: d.jobId, category: d.category, description: d.description, supplier: d.supplier, date: d.date, amountCents, taxCents: cents(d.tax, 'taxCents') ?? 0, chargeCents: d.category === 'material' ? null : cents(d.charge, 'chargeCents') };
      const picture = file && await pictureFrom(file);
      ({ id } = k ? await api<{ id: string }>(path(`/expenses/${k.id}`), body, 'PUT') : await api<{ id: string }>(path('/expenses'), { ...body, confirmed, materialId: d.category === 'material' && d.materialId ? d.materialId : null, paperId: paperId ?? null }));
      if (picture) { setSaved(id); await api(path(`/expenses/${id}/receipt`), picture, 'PUT'); }
    } else if (file) await api(path(`/expenses/${id}/receipt`), await pictureFrom(file), 'PUT');
    toast(k ? 'Expense saved' : 'Expense added');
    onSaved();
  });
  const at = (f: string) => fieldError(error, f);
  const check = (f: ReceiptReading['unsure'][number]) => (reading?.unsure.includes(f) ? 'Hard to read. Check this against the receipt.' : undefined);
  const mark = (f: ReceiptReading['unsure'][number]) => (check(f) ? { style: { backgroundColor: '#fffbeb', borderColor: '#b45309' } } : {});
  const sum = reading && reading.items.reduce((n, i) => n + i.cents, 0) + (toCents(d.tax) ?? 0);
  return <form noValidate className="mt-3 space-y-4" onSubmit={(e: FormEvent) => { e.preventDefault(); save(false); }}>
    <JobSelect value={d.jobId} title={k?.job_title} error={at('jobId')} onChange={jobId => set({ jobId, materialId: '' })} />
    <div className="grid grid-cols-2 gap-4"><SelectField label="Category" value={d.category} error={at('category')} onChange={e => set({ category: e.target.value as CostCategory })}>{COST_CATEGORIES.map(c => <option key={c} value={c}>{COST_LABEL[c]}</option>)}</SelectField><TextField label="Date" type="date" max={today} value={d.date} error={at('date')} hint={check('date')} {...mark('date')} onChange={e => set({ date: e.target.value })} /></div>
    {d.category === 'material' && !k && d.jobId && <MaterialLink jobId={d.jobId} value={d.materialId} error={at('materialId')} onChange={materialId => set({ materialId })} />}
    <TextField label="Supplier" optional maxLength={120} value={d.supplier} error={at('supplier')} hint={check('supplier')} {...mark('supplier')} onChange={e => set({ supplier: e.target.value })} />
    {!d.materialId && <TextField label="Description" optional maxLength={200} value={d.description} error={at('description')} onChange={e => set({ description: e.target.value })} />}
    <div className="grid grid-cols-2 items-start gap-4"><TextField label={`Amount (${currency})`} inputMode="decimal" value={d.amount} error={at('amountCents')} hint={check('totalCents') ?? 'All you paid'} {...mark('totalCents')} onChange={e => set({ amount: e.target.value })} /><TextField label="Tax included" optional inputMode="decimal" value={d.tax} error={at('taxCents')} hint={check('taxCents')} {...mark('taxCents')} onChange={e => set({ tax: e.target.value })} /></div>
    {reading && sum !== toCents(d.amount) && <p className="rounded-lg bg-amber-100 p-3 text-sm text-amber-900">The items and tax add up to {exact(sum!, currency)}, which is not the amount above.</p>}
    {d.category === 'material' ? <p className="text-sm text-slate-600">This is also added to the job’s materials, where you set what the customer pays. It counts once.</p>
      : <TextField label="Charge to the customer" optional inputMode="decimal" value={d.charge} error={at('chargeCents')} hint="Fill this in only if it goes on the invoice. Before tax." onChange={e => set({ charge: e.target.value })} />}
    {!reading && setup.data && !k?.sample && (setup.data.storage ? <div><label className="label mb-1.5" htmlFor="receipt-file">Receipt picture <span className="font-normal text-slate-600">(optional)</span></label><input id="receipt-file" type="file" accept="image/*" className="input cursor-pointer" onChange={e => setFile(e.target.files?.[0] ?? null)} /><p className="mt-1 text-sm text-slate-600">{k?.receipt ? 'A new picture replaces the one you have.' : 'Only you can open it.'}</p></div> : <p className="text-sm text-slate-600">Receipt pictures cannot be kept on this site yet, because file storage is not switched on.</p>)}
    <FormError error={error} />
    <div className="flex flex-wrap gap-2"><button className="button" disabled={busy}>{busy ? 'Saving…' : saved ? 'Try the picture again' : k ? 'Save changes' : 'Add expense'}</button>{error?.field === 'duplicate' && <button type="button" className="button-quiet" disabled={busy} onClick={() => save(true)}>It is a separate purchase, add it</button>}{saved && <button type="button" className="button-quiet" onClick={onSaved}>Continue without it</button>}</div></form>;
}
/** A material written down on site without a price gets this one, instead of being listed a second time. */
function MaterialLink({ jobId, value, error, onChange }: { jobId: string; value: string; error: string | false | null | undefined; onChange: (id: string) => void }) {
  const { path } = useBusiness();
  const job = useApi<JobDetail>(path(`/jobs/${jobId}`));
  const open = job.data?.materials.filter(m => m.unit_cents == null) ?? [];
  return open.length ? <SelectField label="Is it already on the job’s list?" value={value} error={error} hint="Choosing it adds the price there, so it is not counted twice." onChange={e => onChange(e.target.value)}><option value="">No, add it as new</option>{open.map(m => <option key={m.id} value={m.id}>{m.name}, {m.quantity}</option>)}</SelectField> : null;
}

const Paper = ({ paper, className = '' }: { paper: ReceiptPaper; className?: string }) => <div className={`bg-white p-4 text-xs shadow ring-1 ring-slate-200 ${className}`}><p className="text-center font-bold">{paper.heading}</p><p className="mt-1 text-center text-slate-600">{paper.date}</p><dl className="mt-3 space-y-1 border-y border-dashed border-slate-400 py-2">{paper.lines.map(([what, amount]) => <div key={what} className={`flex justify-between gap-3 ${what === 'TOTAL' ? 'font-bold' : ''}`}><dt>{what}</dt><dd className="tabular-nums">{amount}</dd></div>)}</dl><p className="mt-2 text-center text-slate-600">{paper.footer}</p></div>;
export function ScanReceipt() {
  const { path } = useBusiness();
  const navigate = useNavigate();
  const state = useApi<ReceiptSetup>(path('/receipts/setup'));
  const [found, setFound] = useState<{ paper: ReceiptPaper; reading: ReceiptReading } | null>(null);
  const { busy, error, run } = useAction();
  const read = (paper: ReceiptPaper) => void run(async () => setFound({ paper, reading: await api<ReceiptReading>(path('/receipts/read'), { paperId: paper.id }) }));
  return <><PageHeader title="Scan receipt" intro={found ? 'Compare the form with the receipt. Nothing is saved until you add it.' : 'A receipt fills in the expense, and you check it before it is saved.'}>{found && <button type="button" className="button-quiet" onClick={() => setFound(null)}>Choose another receipt</button>}</PageHeader>
    <Loaded state={state} what="receipts">{({ reader, papers }) => (!reader ? <div className="card"><EmptyState icon={ScanLine} title="Receipt reading is not available" action={<Link className="button-quiet" to="/app/expenses?add=1">Add the expense by hand</Link>}>No receipt reading service is connected.</EmptyState></div> : <>
      <div className="notice mb-5"><p><strong>This is a demonstration.</strong> The receipts are fictional and the answers were prepared in advance. TradeGrid cannot read a real receipt yet, and this uses no AI credits.</p></div>
      {!found ? <><FormError error={error} /><ul className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3">{papers.map(p => <li key={p.id} className="card flex flex-col gap-4 p-5"><h2 className="font-semibold">{p.title}</h2><Paper paper={p} className={`mx-auto w-full max-w-64 ${p.id === 'faded' ? '[&_dd]:text-slate-500 [&_dt]:text-slate-500' : ''}`} /><button type="button" className="button mt-auto" disabled={busy} onClick={() => read(p)}>{busy ? 'Reading…' : `Read ${p.title.toLowerCase()}`}</button></li>)}</ul></>
        : <div className="grid items-start gap-5 lg:grid-cols-[20rem_1fr]"><Panel title="The receipt"><Paper paper={found.paper} /><h3 className="mt-5 text-sm font-semibold">Items found</h3><ul className="mt-1 space-y-1 text-sm">{found.reading.items.map(i => <li key={i.name} className="flex justify-between gap-3"><span>{i.name}</span><span className="tabular-nums">{(i.cents / 100).toFixed(2)}</span></li>)}</ul></Panel>
          <Panel title="Check the details" className="max-w-2xl"><ExpenseForm reading={found.reading} paperId={found.paper.id} onSaved={() => navigate('/app/expenses')} start={{ category: found.reading.category, supplier: found.reading.supplier, date: found.reading.date, description: found.reading.items.map(i => i.name).join(', ').slice(0, 200), amount: (found.reading.totalCents / 100).toFixed(2), tax: (found.reading.taxCents / 100).toFixed(2) }} /></Panel></div>}
    </>)}</Loaded></>;
}
