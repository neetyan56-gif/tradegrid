import { useState, type FormEvent } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ClipboardList, Mail, MapPin, Pencil, Phone, Plus, UserRound } from 'lucide-react';
import type { Address, CustomerDetail, CustomerInput, CustomerRow, Page, SavedAddress } from '@tradegrid/shared';
import { useBusiness } from './business';
import { JobList } from './Dashboard';
import { day, plural } from './format';
import { SearchBox, useFilters } from './Jobs';
import { api, useAction, useApi, type ApiError } from './session';
import { EmptyState, FormError, Loaded, PageHeader, Pagination, Panel, SampleTag, TextArea, TextField, toast } from './ui';

export const NO_ADDRESS: Address = { line: '', city: '', region: '', postalCode: '' };
export type CustomerDraft = Omit<CustomerInput, 'address'> & { address: Address };
export const NEW_CUSTOMER: CustomerDraft = { name: '', companyName: '', email: '', phone: '', notes: '', address: NO_ADDRESS };
export const addressText = (a: SavedAddress) => [a.address_line, a.city, [a.region, a.postal_code].filter(Boolean).join(' ')].filter(Boolean).join(', ');
/** An address left empty is no address. One without its street is refused by the server, next to the field. */
export const toCustomer = (d: CustomerDraft): CustomerInput => ({ ...d, address: Object.values(d.address).some(v => v.trim()) ? d.address : null });
/** The server names the field it refused, so the message lands beside it. */
export const fieldError = (error: ApiError | null, name: string) => error?.field === name && error.message;

export function AddressFields({ value, onChange, error, prefix }: { value: Address; onChange: (a: Address) => void; error: ApiError | null; prefix: string }) {
  const field = (key: keyof Address, label: string, optional = true) => <TextField label={label} optional={optional} value={value[key]} maxLength={200} error={fieldError(error, `${prefix}.${key}`)} onChange={e => onChange({ ...value, [key]: e.target.value })} />;
  return <div className="grid gap-4 sm:grid-cols-6"><div className="sm:col-span-6">{field('line', 'Street address')}</div><div className="sm:col-span-3">{field('city', 'City')}</div><div className="sm:col-span-1">{field('region', 'Province')}</div><div className="sm:col-span-2">{field('postalCode', 'Postal code')}</div></div>;
}
export function CustomerFields({ value, onChange, error, prefix = '' }: { value: CustomerDraft; onChange: (v: CustomerDraft) => void; error: ApiError | null; prefix?: string }) {
  const set = (changes: Partial<CustomerDraft>) => onChange({ ...value, ...changes });
  const at = (name: string) => fieldError(error, prefix + name);
  return <div className="space-y-4">
    <div className="grid gap-4 sm:grid-cols-2">
      <TextField label="Customer name" required maxLength={120} value={value.name} error={at('name')} onChange={e => set({ name: e.target.value })} />
      <TextField label="Company" optional maxLength={120} value={value.companyName} error={at('companyName')} onChange={e => set({ companyName: e.target.value })} />
      <TextField label="Email" optional type="email" maxLength={254} value={value.email} error={at('email')} onChange={e => set({ email: e.target.value })} />
      <TextField label="Phone" optional type="tel" maxLength={40} value={value.phone} error={at('phone')} onChange={e => set({ phone: e.target.value })} /></div>
    <AddressFields value={value.address} onChange={address => set({ address })} error={error} prefix={`${prefix}address`} />
    <TextArea label="Customer notes" optional maxLength={2000} value={value.notes} error={at('notes')} onChange={e => set({ notes: e.target.value })} />
  </div>;
}

export function Customers() {
  const { path } = useBusiness();
  const { get, set } = useFilters();
  const state = useApi<Page<CustomerRow>>(path(`/customers?q=${encodeURIComponent(get('q'))}&page=${get('page') || 1}`));
  return <>
    <PageHeader title="Customers" intro="People and companies you work for."><Link className="button" to="/app/customers/new"><Plus size={16} aria-hidden />New customer</Link></PageHeader>
    <div className="mb-4 max-w-md"><SearchBox label="Search customers" value={get('q')} onSearch={q => set({ q })} /></div>
    <Loaded state={state} what="customers">{({ items, total, page, pageSize }) => <>
      <p role="status" className="mb-2 text-sm text-slate-600">{plural(total, 'customer')}</p>
      {!items.length ? <div className="card"><EmptyState icon={UserRound} title={get('q') ? 'No customers match' : 'No customers yet'} action={!get('q') && <Link className="button" to="/app/customers/new">Add a customer</Link>}>{get('q') ? 'Search by name, company, email, phone or street.' : 'Add one here, or while creating a job.'}</EmptyState></div>
        : <ul className="card divide-y divide-slate-100">{items.map(c => <li key={c.id}><Link to={`/app/customers/${c.id}`} className="grid gap-x-6 gap-y-1 px-5 py-3.5 text-sm hover:bg-slate-50 md:grid-cols-[1.2fr_1.2fr_1.5fr_5rem] md:items-center"><span className="min-w-0"><span className="block font-semibold break-words">{c.name}</span>{c.company_name && <span className="block text-slate-600">{c.company_name}</span>}<SampleTag show={c.sample} /></span><span className="min-w-0 text-slate-700"><span className="block break-words">{c.phone}</span><span className="block break-words">{c.email}</span></span><span className="text-slate-700">{c.address}</span><span className="text-slate-600 md:text-right">{plural(c.jobs, 'job')}</span></Link></li>)}</ul>}
      <Pagination {...{ page, pageSize, total }} onPage={p => set({ page: String(p) })} /></>}</Loaded>
  </>;
}

export function Customer() {
  const { path, timezone } = useBusiness();
  const { customerId } = useParams();
  const state = useApi<CustomerDetail>(path(`/customers/${customerId}`));
  return <Loaded state={state} what="this customer">{({ customer: c, addresses, jobs }) => <>
    <PageHeader title={c.name} intro={<span className="flex flex-wrap items-center gap-2">{c.company_name}<span>Customer since {day(c.created_at, timezone)}</span><SampleTag show={c.sample} /></span>}><Link className="button-quiet" to="edit"><Pencil size={16} aria-hidden />Edit</Link><Link className="button" to={`/app/jobs/new?customer=${c.id}`}><Plus size={16} aria-hidden />New job</Link></PageHeader>
    <div className="grid items-start gap-5 lg:grid-cols-3">
      <Panel title="Contact"><ul className="space-y-3 text-sm">{c.phone && <li className="flex gap-3"><Phone size={16} aria-hidden className="mt-0.5 shrink-0" /><a className="link" href={`tel:${c.phone}`}>{c.phone}</a></li>}{c.email && <li className="flex gap-3"><Mail size={16} aria-hidden className="mt-0.5 shrink-0" /><a className="link min-w-0 break-words" href={`mailto:${c.email}`}>{c.email}</a></li>}
        {addresses.map(a => <li key={a.id} className="flex gap-3"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0" /><span>{addressText(a)}{a.id === c.primary_address_id && addresses.length > 1 && <span className="block text-slate-600">Main address</span>}</span></li>)}
        {!c.phone && !c.email && !addresses.length && <li className="text-slate-600">No contact details saved.</li>}</ul>{c.notes && <p className="mt-4 border-t border-slate-100 pt-4 text-sm whitespace-pre-wrap">{c.notes}</p>}</Panel>
      <Panel title="Job history" flush className="lg:col-span-2"><JobList jobs={jobs} time={j => (j.scheduled_start ? day(j.scheduled_start, timezone) : 'No date')} empty={<EmptyState icon={ClipboardList} title="No jobs for this customer yet">Start one with New job.</EmptyState>} /></Panel>
    </div></>}</Loaded>;
}

export function CustomerEditor() {
  const { path } = useBusiness();
  const { customerId } = useParams();
  if (!customerId) return <CustomerForm initial={NEW_CUSTOMER} />;
  return <EditCustomer url={path(`/customers/${customerId}`)} />;
}
function EditCustomer({ url }: { url: string }) {
  const state = useApi<CustomerDetail>(url);
  return <Loaded state={state} what="this customer">{({ customer: c, addresses }) => {
    const a = addresses.find(x => x.id === c.primary_address_id);
    return <CustomerForm key={c.id} id={c.id} updatedAt={c.updated_at} initial={{ name: c.name, companyName: c.company_name ?? '', email: c.email ?? '', phone: c.phone ?? '', notes: c.notes ?? '', address: a ? { line: a.address_line, city: a.city ?? '', region: a.region ?? '', postalCode: a.postal_code ?? '' } : NO_ADDRESS }} />;
  }}</Loaded>;
}
function CustomerForm({ id, updatedAt, initial }: { id?: string; updatedAt?: string | null; initial: CustomerDraft }) {
  const { path } = useBusiness();
  const navigate = useNavigate();
  const [value, setValue] = useState(initial);
  const { busy, error, run } = useAction();
  const submit = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    const saved = await api<{ id: string }>(path(id ? `/customers/${id}` : '/customers'), { ...toCustomer(value), updatedAt }, id ? 'PUT' : 'POST');
    toast(id ? 'Customer saved' : 'Customer added');
    navigate(`/app/customers/${saved.id}`, { replace: true });
  }); };
  return <form noValidate onSubmit={submit} className="max-w-3xl"><PageHeader title={id ? 'Edit customer' : 'New customer'} intro={id && 'A changed address applies to new jobs. Past jobs keep the address they were done at.'} />
    <div className="card p-5"><CustomerFields value={value} onChange={setValue} error={error} /></div>
    <div className="mt-4 space-y-4"><FormError error={error} /><div className="flex gap-2"><button className="button" disabled={busy}>{busy ? 'Saving…' : id ? 'Save changes' : 'Add customer'}</button><Link className="button-quiet" to={id ? `/app/customers/${id}` : '/app/customers'}>Cancel</Link></div></div></form>;
}
