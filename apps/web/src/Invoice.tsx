import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { Ban, Check, FileText, Pencil, Plus, Printer, Send, Sparkles, Trash2, TriangleAlert } from 'lucide-react';
import { invoiceTotals, jobNumber, LINE_KINDS, lineCents, MAX_CENTS, MAX_LINES, PAYMENT_METHODS, type InvoiceAssist, type InvoiceDetail, type InvoiceInput, type InvoicePayment, type InvoiceState, type InvoiceSuggestion, type LineKind, type Party, type PaymentMethod, type Tax } from '@tradegrid/shared';
import { useBusiness } from './business';
import { fieldError } from './Customers';
import { dateLabel, exact, fullDate, INVOICE_LABEL, toCents, toRate } from './format';
import { JobSelect } from './Money';
import { api, useAction, useApi, type ApiError } from './session';
import { ConfirmDialog, DemoTag, Dialog, EmptyState, FormError, InvoiceTag, Loaded, PageHeader, Panel, SampleTag, SelectField, TextArea, TextField, toast } from './ui';

const longDate = (date: string) => dateLabel(date, { month: 'long', day: 'numeric', year: 'numeric' });
const amountText = (cents: number | null) => (cents === null ? '' : (cents / 100).toFixed(2));

/* Taxes, also used in Settings. The owner types every rate: nothing is guessed from where the business is. */
export type TaxText = { name: string; rate: string };
export const taxText = (taxes: Tax[]): TaxText[] => taxes.map(t => ({ name: t.name, rate: String(t.rate / 1000) }));
export const readTaxes = (taxes: TaxText[]) => taxes.map(t => ({ name: t.name, rate: toRate(t.rate) }));
export function TaxFields({ value, onChange, error }: { value: TaxText[]; onChange: (t: TaxText[]) => void; error: ApiError | null }) {
  const set = (i: number, change: Partial<TaxText>) => onChange(value.map((t, n) => (n === i ? { ...t, ...change } : t)));
  return <fieldset><legend className="label">Taxes</legend><p className="mt-1 text-sm text-slate-600">Enter the taxes you must charge. TradeGrid does not choose a rate for you.</p>
    <ul className="mt-2 space-y-2">{value.map((t, i) => <li key={i} className="flex items-start gap-2"><div className="flex-1"><TextField label="Tax name" placeholder="HST" maxLength={40} value={t.name} error={fieldError(error, `taxes.${i}.name`)} onChange={e => set(i, { name: e.target.value })} /></div><div className="w-28"><TextField label="Rate (%)" inputMode="decimal" value={t.rate} error={fieldError(error, `taxes.${i}.rate`)} onChange={e => set(i, { rate: e.target.value })} /></div><button type="button" className="icon-button mt-6.5" aria-label={`Remove ${t.name || 'tax'}`} onClick={() => onChange(value.filter((_, n) => n !== i))}><Trash2 size={16} aria-hidden /></button></li>)}</ul>
    {value.length < 3 && <button type="button" className="button-quiet mt-3" onClick={() => onChange([...value, { name: '', rate: '' }])}><Plus size={16} aria-hidden />Add a tax</button>}</fieldset>;
}

/* Writing an invoice */
type LineText = { key: number; kind: LineKind; description: string; quantity: string; price: string };
type Draft = Omit<InvoiceSuggestion['draft'], 'items'> & { items: InvoiceSuggestion['draft']['items'] };
const KIND: Record<LineKind, { title: string; add: string; what: string; quantity: string; price: string }> = {
  labour: { title: 'Labour', add: 'Add labour', what: 'Work done', quantity: 'Hours', price: 'Rate per hour' },
  material: { title: 'Materials', add: 'Add material', what: 'Material', quantity: 'Quantity', price: 'Customer price' },
  charge: { title: 'Additional charges', add: 'Add charge', what: 'Charge', quantity: 'Quantity', price: 'Amount' },
};
let lastKey = 0;
const toText = (items: Draft['items']): LineText[] => LINE_KINDS.flatMap(kind => items.filter(i => i.kind === kind)).map(i => ({ key: ++lastKey, kind: i.kind, description: i.description, quantity: String(i.quantity), price: amountText(i.unitCents) }));

function InvoiceForm({ start, currency, action, onSave, notice, confirm }: { start: Draft; currency: string; action: string; confirm?: string; onSave: (input: InvoiceInput) => Promise<unknown>; notice?: ReactNode }) {
  const [d, setDraft] = useState({ work: start.work, notes: start.notes, issueDate: start.issueDate, dueDate: start.dueDate });
  const [items, setItems] = useState(() => toText(start.items));
  const [taxes, setTaxes] = useState(() => taxText(start.taxes));
  const [discount, setDiscount] = useState(start.discountRate !== null ? { type: 'rate', text: String(start.discountRate / 1000) } : start.discountCents ? { type: 'amount', text: amountText(start.discountCents) } : { type: '', text: '' });
  const { busy, error, run } = useAction();
  const [checked, setChecked] = useState(!confirm);
  const setLine = (key: number, change: Partial<LineText>) => setItems(items.map(i => (i.key === key ? { ...i, ...change } : i)));
  const add = (kind: LineKind) => setItems(LINE_KINDS.flatMap(k => [...items.filter(i => i.kind === k), ...(k === kind ? [{ key: ++lastKey, kind, description: '', quantity: '1', price: '' }] : [])]));
  const input = {
    ...d, items: items.map(i => ({ kind: i.kind, description: i.description, quantity: i.quantity.trim() ? Number(i.quantity) : null, unitCents: toCents(i.price) })), taxes: readTaxes(taxes),
    // An unreadable discount is sent as one the server refuses. It must never quietly become no discount.
    discountCents: discount.type === 'amount' ? toCents(discount.text) : 0, discountRate: discount.type === 'rate' ? toRate(discount.text) ?? 0 : null,
  };
  // The same calculation as the server, over what can already be read. The server works it out again when saving.
  const readable = (quantity: number | null, cents: number | null) => quantity !== null && quantity > 0 && quantity <= 1_000_000 && cents !== null && cents <= MAX_CENTS;
  const totals = invoiceTotals({ items: input.items.map(i => (readable(i.quantity, i.unitCents) ? { quantity: i.quantity!, unitCents: i.unitCents! } : { quantity: 0, unitCents: 0 })), discountCents: input.discountCents ?? 0, discountRate: input.discountRate, taxes: input.taxes.map(t => ({ ...t, rate: t.rate ?? 0 })) });
  const unpriced = items.filter(i => toCents(i.price) === null).length;
  const submit = (e: FormEvent) => { e.preventDefault(); void run(() => onSave(input as InvoiceInput)); };
  return <form noValidate onSubmit={submit} className="grid items-start gap-5 xl:grid-cols-[1fr_20rem]">
    <div className="min-w-0 space-y-5">{notice}
      <Panel title="Items to charge"><div className="space-y-6">{LINE_KINDS.map(kind => { const k = KIND[kind]; const own = items.filter(i => i.kind === kind); return <fieldset key={kind}><legend className="font-semibold">{k.title}</legend>
        {own.length ? <ul className="mt-2 divide-y divide-slate-200 sm:divide-y-0">{own.map((i, n) => { const at = (f: string) => fieldError(error, `items.${items.indexOf(i)}.${f}`); const total = lineCents(input.items[items.indexOf(i)]!.quantity || 0, Math.min(toCents(i.price) ?? 0, MAX_CENTS)); return <li key={i.key} className={`grid grid-cols-2 items-start gap-x-3 gap-y-2 py-3 sm:grid-cols-[1fr_5.5rem_7rem_6.5rem_2.5rem] sm:py-1 ${n ? '[&_label]:sm:sr-only' : ''}`}>
          <div className="col-span-2 sm:col-span-1"><TextField label={k.what} maxLength={200} value={i.description} error={at('description')} onChange={e => setLine(i.key, { description: e.target.value })} /></div>
          <TextField label={k.quantity} type="number" min={0} step="any" inputMode="decimal" value={i.quantity} error={at('quantity')} onChange={e => setLine(i.key, { quantity: e.target.value })} />
          <TextField label={k.price} inputMode="decimal" placeholder="0.00" value={i.price} error={at('unitCents')} onChange={e => setLine(i.key, { price: e.target.value })} />
          <p className={`self-center text-sm font-semibold tabular-nums sm:text-right ${n ? 'sm:self-start sm:pt-2.5' : 'sm:self-start sm:pt-9'}`}><span className="font-normal text-slate-600 sm:sr-only">Line total </span>{exact(total, currency)}</p>
          <button type="button" className={`icon-button justify-self-end ${n ? '' : 'sm:mt-6.5'}`} aria-label={`Remove ${i.description || k.what.toLowerCase()}`} onClick={() => setItems(items.filter(x => x.key !== i.key))}><Trash2 size={16} aria-hidden /></button></li>; })}</ul>
          : <p className="mt-1 text-sm text-slate-600">None.</p>}
        <button type="button" className="button-quiet mt-2" disabled={items.length >= MAX_LINES} onClick={() => add(kind)}><Plus size={16} aria-hidden />{k.add}</button></fieldset>; })}</div></Panel>
      <Panel title="Discount and taxes"><div className="grid gap-6 lg:grid-cols-2"><div className="grid grid-cols-2 content-start items-start gap-3"><SelectField label="Discount" value={discount.type} onChange={e => setDiscount({ type: e.target.value, text: '' })}><option value="">No discount</option><option value="amount">Amount</option><option value="rate">Percentage</option></SelectField>{discount.type && <TextField label={discount.type === 'rate' ? 'Percent off' : `Amount off (${currency})`} inputMode="decimal" value={discount.text} error={fieldError(error, 'discountCents') || fieldError(error, 'discountRate')} onChange={e => setDiscount({ ...discount, text: e.target.value })} />}<p className="col-span-2 text-sm text-slate-600">Taken off before tax.</p></div><TaxFields value={taxes} onChange={setTaxes} error={error} /></div></Panel>
      <Panel title="What the customer reads"><div className="space-y-4"><TextArea label="Work description" optional maxLength={2000} value={d.work} error={fieldError(error, 'work')} onChange={e => setDraft({ ...d, work: e.target.value })} /><TextArea label="Notes and payment instructions" optional maxLength={2000} value={d.notes} error={fieldError(error, 'notes')} onChange={e => setDraft({ ...d, notes: e.target.value })} /></div></Panel>
    </div>
    <div className="space-y-5 xl:sticky xl:top-20"><Panel title="Summary"><div className="grid grid-cols-2 gap-3 xl:grid-cols-1"><TextField label="Issue date" type="date" value={d.issueDate} error={fieldError(error, 'issueDate')} onChange={e => setDraft({ ...d, issueDate: e.target.value })} /><TextField label="Due date" type="date" value={d.dueDate} error={fieldError(error, 'dueDate')} onChange={e => setDraft({ ...d, dueDate: e.target.value })} /></div>
      <dl aria-label="Totals" className="mt-5 space-y-1.5 border-t border-slate-200 pt-4 text-sm"><Sum label="Items" value={exact(totals.itemsCents, currency)} />{totals.discountCents > 0 && <Sum label="Discount" value={`−${exact(totals.discountCents, currency)}`} />}{totals.taxes.map((t, i) => <Sum key={i} label={`${t.name || 'Tax'} ${t.rate / 1000}%`} value={exact(t.cents, currency)} />)}<Sum strong label={`Total (${currency})`} value={exact(totals.totalCents, currency)} /></dl>
      {unpriced > 0 && <p className="mt-3 text-sm font-medium text-red-800">{unpriced === 1 ? 'One line has' : `${unpriced} lines have`} no price yet.</p>}
      <div className="mt-4 space-y-3"><FormError error={error} />{confirm && <label className="flex cursor-pointer gap-3 text-sm"><input type="checkbox" className="mt-0.5 size-4 shrink-0 accent-emerald-brand" checked={checked} onChange={e => setChecked(e.target.checked)} />{confirm}</label>}<button className="button w-full" disabled={busy || !checked}>{busy ? 'Saving…' : action}</button><p className="text-sm text-slate-600">Saves a draft. You check the finished page before anything counts as sent.</p></div></Panel></div>
  </form>;
}
const Sum = ({ label, value, strong }: { label: string; value: string; strong?: boolean }) => <div className={`flex justify-between gap-4 ${strong ? 'border-t border-slate-300 pt-2 text-base font-bold' : ''}`}><dt>{label}</dt><dd className="tabular-nums">{value}</dd></div>;

export function NewInvoice() {
  const [params, setParams] = useSearchParams();
  const [jobId, setJobId] = useState('');
  const job = params.get('job');
  if (job) return <FromJob key={job} jobId={job} />;
  return <><PageHeader title="New invoice" intro="An invoice starts from a job, so its customer, hours and materials are filled in for you." /><div className="card max-w-xl space-y-4 p-5"><JobSelect value={jobId} onChange={setJobId} /><button type="button" className="button" disabled={!jobId} onClick={() => setParams({ job: jobId })}>Continue</button></div></>;
}
function FromJob({ jobId }: { jobId: string }) {
  const { path } = useBusiness();
  const navigate = useNavigate();
  const state = useApi<InvoiceSuggestion>(path(`/jobs/${jobId}/invoice-draft`));
  const [another, setAnother] = useState(false);
  const [assisted, setAssisted] = useState<InvoiceAssist | null>(null);
  const assistant = useAction();
  const [key] = useState(() => crypto.randomUUID());
  return <Loaded state={state} what="the invoice">{({ job, currency, existing, draft, labourRateSet, canAssist }) => <>
    <PageHeader title="New invoice" intro={<>For {job.customer_name}, <Link className="link" to={`/app/jobs/${job.id}`}>{jobNumber(job.number)}, {job.title}</Link></>} />
    {existing.length > 0 && !another ? <div className="card max-w-xl p-5"><h2 className="font-semibold">This job already has an invoice</h2><ul className="mt-3 space-y-2 text-sm">{existing.map(i => <li key={i.id} className="flex items-center gap-3"><Link className="link" to={`/app/invoices/${i.id}`}>{i.number}</Link><InvoiceTag state={i.state} /></li>)}</ul><p className="mt-4 text-sm">Create another only for work that is not on {existing.length === 1 ? 'it' : 'them'} yet. It starts empty, so nothing is charged twice.</p><button type="button" className="button-quiet mt-4" onClick={() => setAnother(true)}>Create another invoice</button></div>
      : <InvoiceForm key={assisted ? 'assisted' : 'job'} start={assisted?.draft ?? draft} confirm={assisted ? 'I checked every line, and this work was done.' : undefined} currency={currency} action="Save draft" onSave={async input => { const { id } = await api<{ id: string }>(path('/invoices'), { ...input, jobId: job.id, another }); toast('Draft saved'); navigate(`/app/invoices/${id}`, { replace: true }); }}
        notice={!existing.length && (assisted ? <Sources draft={assisted.draft} {...assisted.assist} /> : <div className="notice"><p>{draft.items.length ? 'Filled in from the job. Check every line before you save.' : 'This job has no hours or priced work yet, so add the lines yourself.'}</p>{!labourRateSet && draft.items.some(i => i.kind === 'labour') && <p className="mt-1">You have not set what customers pay per hour. Enter a rate below, or <Link className="link" to="/app/settings?section=billing">set it once in Settings</Link>. Your team’s wages are never used here.</p>}
          {canAssist && <div className="mt-3 flex flex-wrap items-center gap-3 border-t border-emerald-brand/30 pt-3"><button type="button" className="button-quiet" disabled={assistant.busy} onClick={() => void assistant.run(async () => setAssisted(await api<InvoiceAssist>(path(`/jobs/${jobId}/invoice-assist`), { key })))}><Sparkles size={16} aria-hidden />{assistant.busy ? 'Drafting…' : 'Try AI Invoice Builder'}</button><p className="text-slate-700">Shows where each line comes from and what is missing. Simulated, no credits used.</p></div>}<FormError error={assistant.error} /></div>)} />}
  </>}</Loaded>;
}
const Sources = ({ draft, sources, missing }: { draft: InvoiceSuggestion['draft'] } & InvoiceAssist['assist']) => <Panel title="Where this draft comes from" action={<DemoTag />}><div className="grid gap-5 text-sm md:grid-cols-2">
  <div><h3 className="font-semibold">From your records</h3>{sources.length ? <ul className="mt-2 space-y-2">{sources.map((s, i) => <li key={i} className="flex gap-2"><Check size={16} aria-hidden className="mt-0.5 shrink-0 text-emerald-brand" /><span>{draft.items[i]!.description}<span className="block text-slate-600">{s}</span></span></li>)}</ul> : <p className="mt-2 text-slate-600">No work is recorded, so there are no lines.</p>}</div>
  <div><h3 className="font-semibold">Check this yourself</h3>{missing.length ? <ul className="mt-2 space-y-2">{missing.map(m => <li key={m} className="flex gap-2"><TriangleAlert size={16} aria-hidden className="mt-0.5 shrink-0 text-amber-700" />{m}</li>)}</ul> : <p className="mt-2 text-slate-600">Nothing is missing. Prices and hours still need your eye.</p>}</div></div>
  <p className="mt-4 border-t border-slate-100 pt-3 text-sm text-slate-600">Work, quantities and prices are never invented. Today’s wording is copied from the job. A connected AI service would only reword it.</p></Panel>;
export function EditInvoice() {
  const { path } = useBusiness();
  const { invoiceId } = useParams();
  const navigate = useNavigate();
  const state = useApi<InvoiceDetail>(path(`/invoices/${invoiceId}`));
  return <Loaded state={state} what="the invoice">{({ invoice: i, items, taxes, to }) => (i.state !== 'draft' ? <><PageHeader title={i.number} /><p className="notice">Only a draft can be changed. <Link className="link" to={`/app/invoices/${i.id}`}>Open this invoice</Link></p></> : <>
    <PageHeader title={`Edit ${i.number}`} intro={`For ${to.name}`} />
    <InvoiceForm currency={i.currency} action="Save changes" start={{ work: i.work ?? '', notes: i.notes ?? '', issueDate: i.issue_date, dueDate: i.due_date ?? i.issue_date, items, taxes, discountCents: i.discount_cents, discountRate: i.discount_rate }}
      onSave={async input => { await api(path(`/invoices/${i.id}`), { ...input, version: i.version }, 'PUT'); toast('Draft saved'); navigate(`/app/invoices/${i.id}`); }} /></>)}</Loaded>;
}

/* Reading one */
export function InvoicePage() {
  const { path } = useBusiness();
  const { invoiceId } = useParams();
  const state = useApi<InvoiceDetail>(path(`/invoices/${invoiceId}`));
  return <Loaded state={state} what="this invoice">{data => <OpenInvoice data={data} reload={state.reload} />}</Loaded>;
}
const METHOD_LABEL: Record<PaymentMethod, string> = { cash: 'Cash', cheque: 'Cheque', e_transfer: 'E-transfer', bank_transfer: 'Bank transfer', card: 'Card', other: 'Other' };
function OpenInvoice({ data, reload }: { data: InvoiceDetail; reload: () => void }) {
  const { path, timezone } = useBusiness();
  const { invoice: i, payments } = data;
  const [asking, setAsking] = useState<'sent' | 'cancel' | 'pay' | InvoicePayment | null>(null);
  const { busy, error, run } = useAction();
  const url = path(`/invoices/${i.id}`);
  const owed = i.total_cents - i.paid_cents;
  const open = i.state === 'sent' || i.state === 'partially_paid' || i.state === 'overdue';
  // A saved PDF takes its file name from the page title.
  useEffect(() => { document.title = `${i.number} | TradeGrid`; }, [i.number]);
  const act = (work: () => Promise<unknown>, done: string) => void run(async () => { await work(); toast(done); setAsking(null); reload(); });
  const close = () => setAsking(null);
  return <><div className="print:hidden"><PageHeader title={i.number} intro={<span className="flex flex-wrap items-center gap-2"><InvoiceTag state={i.state} /><SampleTag show={i.sample} /><Link className="link" to={`/app/jobs/${i.job_id}`}>{jobNumber(i.job_number)}, {i.job_title}</Link></span>}>
      {i.state === 'draft' && <><Link className="button-quiet" to="edit"><Pencil size={16} aria-hidden />Edit</Link><button type="button" className="button" onClick={() => setAsking('sent')}><Send size={16} aria-hidden />Mark as sent</button></>}
      {open && <button type="button" className="button" onClick={() => setAsking('pay')}><Plus size={16} aria-hidden />Record payment</button>}
      <button type="button" className="button-quiet" onClick={() => window.print()}><Printer size={16} aria-hidden />Print or save as PDF</button>
      {(i.state === 'draft' || (open && !i.paid_cents)) && <button type="button" className="button-quiet" onClick={() => setAsking('cancel')}><Ban size={16} aria-hidden />Cancel invoice</button>}</PageHeader></div>
    <div className="grid items-start gap-5 xl:grid-cols-[1fr_20rem]"><InvoicePaper data={data} />
      <div className="space-y-5"><Panel title="Payments" flush><dl className="space-y-1.5 px-5 pb-4 text-sm"><Sum label="Invoice total" value={exact(i.total_cents, i.currency)} /><Sum label="Received" value={exact(i.paid_cents, i.currency)} />{open && <Sum strong label="Still owed" value={exact(owed, i.currency)} />}</dl>
        {payments.length > 0 && <ul className="divide-y divide-slate-100 border-t border-slate-100">{payments.map(p => <li key={p.id} className="flex items-start gap-3 px-5 py-3 text-sm"><div className="min-w-0 flex-1"><p className="font-semibold tabular-nums">{exact(p.amount_cents, i.currency)}</p><p className="text-slate-600">{[p.method && METHOD_LABEL[p.method], fullDate(p.received_at, timezone)].filter(Boolean).join(', ')}</p>{p.note && <p className="break-words">{p.note}</p>}</div>{!!p.manual && <button type="button" className="icon-button -my-1" aria-label={`Remove payment of ${exact(p.amount_cents, i.currency)}`} onClick={() => setAsking(p)}><Trash2 size={16} aria-hidden /></button>}</li>)}</ul>}
        <p className="border-t border-slate-100 px-5 py-3 text-sm text-slate-600">{i.state === 'draft' ? 'Payments can be recorded once the invoice is marked as sent.' : 'You write down payments you already received. TradeGrid never moves money.'}</p></Panel>
        <Panel title="Sending"><p className="text-sm">TradeGrid does not email or deliver invoices. Save this one as a PDF and pass it on yourself{i.state === 'draft' ? ', then mark it as sent' : ''}.</p></Panel></div></div>
    {asking === 'sent' && <ConfirmDialog title={`Mark ${i.number} as sent?`} action="Mark as sent" busy={busy} error={error} onClose={close} onConfirm={() => act(() => api(`${url}/sent`, { version: i.version }), 'Marked as sent')}><p>Do this once you have given it to {data.to.name}. TradeGrid does not deliver it for you.</p><p>The {exact(i.total_cents, i.currency)} then counts as invoiced and still owed, and the invoice can no longer be edited.</p></ConfirmDialog>}
    {asking === 'cancel' && <ConfirmDialog title={`Cancel ${i.number}?`} action="Cancel invoice" danger busy={busy} error={error} onClose={close} onConfirm={() => act(() => api(`${url}/cancel`, { version: i.version }), 'Invoice cancelled')}><p>It stays in your records as cancelled and no longer counts as owed. This cannot be undone. You can then create a new invoice for the job.</p></ConfirmDialog>}
    {asking === 'pay' && <PaymentDialog url={url} owed={owed} currency={i.currency} onClose={close} onSaved={() => { close(); reload(); }} />}
    {asking !== null && typeof asking === 'object' && <ConfirmDialog title="Remove this payment?" action="Remove payment" danger busy={busy} error={error} onClose={close} onConfirm={() => act(() => api(`${url}/payments/${asking.id}`, {}, 'DELETE'), 'Payment removed')}><p>Use this only if {exact(asking.amount_cents, i.currency)} was recorded by mistake. The amount counts as owed again.</p></ConfirmDialog>}
  </>;
}
function PaymentDialog({ url, owed, currency, onClose, onSaved }: { url: string; owed: number; currency: string; onClose: () => void; onSaved: () => void }) {
  const { today } = useBusiness();
  const [d, setDraft] = useState({ amount: amountText(owed), date: today, method: 'e_transfer', note: '' });
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(`${url}/payments`, { amountCents: toCents(d.amount), date: d.date, method: d.method, note: d.note }); toast('Payment recorded'); onSaved(); }); };
  return <Dialog title="Record payment" onClose={onClose}><form noValidate className="mt-3 space-y-4" onSubmit={submit}><p className="text-sm text-slate-600">For money you already received. Nothing is charged. On the staging site, enter made-up payments only.</p>
    <div className="grid grid-cols-2 gap-4"><TextField label={`Amount (${currency})`} inputMode="decimal" value={d.amount} error={fieldError(error, 'amountCents')} hint={`${exact(owed, currency)} is still owed`} onChange={e => setDraft({ ...d, amount: e.target.value })} /><TextField label="Received on" type="date" max={today} value={d.date} error={fieldError(error, 'date')} onChange={e => setDraft({ ...d, date: e.target.value })} /></div>
    <SelectField label="Paid by" value={d.method} onChange={e => setDraft({ ...d, method: e.target.value })}>{PAYMENT_METHODS.map(m => <option key={m} value={m}>{METHOD_LABEL[m]}</option>)}</SelectField><TextField label="Note" optional maxLength={200} value={d.note} onChange={e => setDraft({ ...d, note: e.target.value })} />
    <FormError error={error} /><button className="button" disabled={busy}>{busy ? 'Saving…' : 'Record payment'}</button></form></Dialog>;
}

const PartyLines = ({ party }: { party: Party }) => <>{party.company && party.company !== party.name && <p>{party.company}</p>}{party.address && <p className="whitespace-pre-line">{party.address}</p>}{party.phone && <p>{party.phone}</p>}{party.email && <p className="break-words">{party.email}</p>}</>;
const PAPER_NOTE: Partial<Record<InvoiceState, string>> = { draft: 'Draft, not yet issued', cancelled: 'Cancelled. Nothing is owed on this invoice.' };
/** The page the customer gets. Printing shows only this. */
function InvoicePaper({ data: { invoice: i, items, taxes, from, to, logo } }: { data: InvoiceDetail }) {
  const show = (cents: number) => exact(cents, i.currency);
  // The stored totals are what was agreed. Only the split between several taxes is worked out again.
  const split = invoiceTotals({ items, taxes, discountCents: i.discount_cents, discountRate: null });
  const kinds = LINE_KINDS.map(kind => [kind, items.flatMap((item, n) => (item.kind === kind ? [{ ...item, total: split.lines[n]! }] : []))] as const).filter(([, own]) => own.length);
  const issued = i.state !== 'draft' && i.state !== 'cancelled';
  return <article aria-label={`Invoice ${i.number}`} className="report card min-w-0 overflow-hidden text-sm print:rounded-none print:border-0"><div className="h-2 bg-emerald-brand [print-color-adjust:exact]" /><div className="p-5 sm:p-8 print:px-0 print:pt-5 print:pb-0">
    <header className="flex flex-wrap items-start justify-between gap-x-8 gap-y-5"><div className="min-w-0">{logo && <img src={`data:image/jpeg;base64,${logo}`} alt={`${from.name} logo`} className="mb-3 max-h-20 max-w-52 object-contain" />}<p className="text-lg font-bold">{from.name}</p><div className="mt-1 text-slate-700"><PartyLines party={from} />{from.taxNumber && <p>Tax number {from.taxNumber}</p>}</div></div>
      <div className="sm:text-right"><h2 className="text-3xl font-bold tracking-tight">Invoice</h2><p className="mt-1 text-base font-semibold">{i.number}</p>{PAPER_NOTE[i.state] && <p className="mt-1 font-semibold text-red-800">{PAPER_NOTE[i.state]}</p>}{!!i.sample && <p className="mt-1 text-slate-600">Sample with made-up details. Not a real bill.</p>}</div></header>
    <div className="mt-8 print:mt-5 grid gap-6 sm:grid-cols-2 print:grid-cols-2"><div><h3 className="text-slate-600">Bill to</h3><p className="mt-1 text-base font-semibold">{to.name}</p><div className="text-slate-700"><PartyLines party={to} /></div></div>
      <dl className="grid h-fit grid-cols-[auto_1fr] gap-x-6 gap-y-1 sm:justify-self-end">{([['Issued', longDate(i.issue_date)], ...(i.due_date ? [['Due', longDate(i.due_date)]] : []), ['Job', `${jobNumber(i.job_number)}, ${i.job_title}`], ...(issued ? [['Status', INVOICE_LABEL[i.state]]] : [])] as [string, string][]).map(([k, v]) => <div key={k} className="contents"><dt className="text-slate-600">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl></div>
    {i.work && <div className="mt-6 print:mt-4"><h3 className="text-slate-600">Work</h3><p className="mt-1 max-w-prose whitespace-pre-wrap">{i.work}</p></div>}
    <table className="mt-8 print:mt-5 w-full text-left"><thead><tr className="border-b-2 border-midnight"><th className="py-2 print:py-1.5 pr-3 font-semibold">Item</th><th className="hidden px-3 py-2 print:py-1.5 text-right font-semibold sm:table-cell print:table-cell">Quantity</th><th className="hidden px-3 py-2 print:py-1.5 text-right font-semibold sm:table-cell print:table-cell">Price</th><th className="py-2 print:py-1.5 pl-3 text-right font-semibold">Amount</th></tr></thead>
      {kinds.map(([kind, own]) => <tbody key={kind}><tr><th scope="rowgroup" colSpan={4} className="pt-4 pb-1 print:pt-2.5 font-semibold text-slate-600">{KIND[kind].title}</th></tr>{own.map((l, n) => <tr key={n} className="break-inside-avoid border-b border-slate-200 align-top"><td className="py-2 print:py-1.5 pr-3 break-words">{l.description}<span className="block text-slate-600 sm:hidden print:hidden">{l.quantity} × {show(l.unitCents)}</span></td><td className="hidden px-3 py-2 print:py-1.5 text-right tabular-nums sm:table-cell print:table-cell">{l.quantity}{kind === 'labour' && ' h'}</td><td className="hidden px-3 py-2 print:py-1.5 text-right tabular-nums sm:table-cell print:table-cell">{show(l.unitCents)}</td><td className="py-2 print:py-1.5 pl-3 text-right tabular-nums">{show(l.total)}</td></tr>)}</tbody>)}</table>
    <dl aria-label="Invoice totals" className="mt-5 ml-auto w-full max-w-72 break-inside-avoid space-y-1.5">{i.discount_cents > 0 && <><Sum label="Items" value={show(i.subtotal_cents + i.discount_cents)} /><Sum label={i.discount_rate ? `Discount ${i.discount_rate / 1000}%` : 'Discount'} value={`−${show(i.discount_cents)}`} /></>}<Sum label="Subtotal" value={show(i.subtotal_cents)} />{split.taxes.map((t, n) => <Sum key={n} label={`${t.name} ${t.rate / 1000}%`} value={show(t.cents)} />)}<Sum strong label={`Total (${i.currency})`} value={show(i.total_cents)} />{issued && i.paid_cents > 0 && <><Sum label="Received" value={`−${show(i.paid_cents)}`} /><Sum strong label="Still owed" value={show(i.total_cents - i.paid_cents)} /></>}</dl>
    {i.notes && <div className="mt-8 print:mt-5 break-inside-avoid border-t border-slate-200 pt-4"><h3 className="text-slate-600">Notes</h3><p className="mt-1 max-w-prose whitespace-pre-wrap">{i.notes}</p></div>}
  </div></article>;
}
export const NoInvoices = ({ filtered }: { filtered: boolean }) => <div className="card"><EmptyState icon={FileText} title={filtered ? 'No invoices match' : 'No invoices yet'} action={!filtered && <Link className="button" to="/app/invoices/new">Create an invoice</Link>}>{filtered ? 'Try another status or search.' : 'Create one from a job. Its hours, materials and customer are filled in for you.'}</EmptyState></div>;
