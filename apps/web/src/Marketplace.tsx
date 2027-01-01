import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { ArrowLeft, CircleCheck, Inbox, Plus, Search, Store } from 'lucide-react';
import { AVAILABILITY, commissionOn, DEMO_CUSTOMERS, LISTING_PICTURES, LISTING_STATUSES, PRICINGS, TRADE_GUIDE, type BusinessCard, type Listing, type ListingCard, type ListingInput, type ListingStatus, type OwnProfile, type Page, type Pricing, type ServiceRequest, type ServiceRequests } from '@tradegrid/shared';
import { useBusiness } from './business';
import { dayAndTime, exact, toCents } from './format';
import { SearchBox, useFilters } from './Jobs';
import { Photo } from './marketing/parts';
import { PHOTOS, type PhotoId } from './marketing/photos';
import { slotLabel } from './Requests';
import { api, useAction, useApi } from './session';
import { TRADE_ICONS } from './trades';
import { Dialog, EmptyState, FormError, Loaded, PageHeader, Pagination, Panel, SampleTag, Segments, SelectField, TextArea, TextField, toast } from './ui';
import { Act, as, BusinessRow, ConnectHeader, FictionalTag, OPEN_LABEL, OpenLabel, OtherSide, PhotoNote, Picture, priceText, SaveButton, ServiceRow, StateTag, TradeOptions, useOpen, tradeName } from './connectParts';

const Header = ({ children }: { children?: ReactNode }) => <ConnectHeader title="Marketplace" intro="Customers find a trade and ask for a time. Businesses list what they offer. Everyone here is fictional, and no money moves."
  links={[['/app/marketplace', 'Find services', true], ['/app/marketplace/requests', 'Requests'], ['/app/marketplace/listings', 'My services'], ['/app/marketplace/profile', 'My profile']]}>{children}</ConnectHeader>;
const PRICING_LABEL: Record<Pricing, string> = { fixed: 'Fixed price', from: 'Starting price', quote: 'Request a quote' };
/** The photograph that stands for each trade in the directory. */
const TRADE_PHOTO: Record<string, PhotoId> = { plumbing: 'valves', electrical: 'switchgear', hvac: 'condensers', roofing: 'tiles', construction: 'framing', landscaping: 'pavers' };

/* Find */
export function Marketplace() {
  const { get, set, params } = useFilters();
  const trade = get('trade');
  const businesses = get('show') === 'businesses';
  return <><Header />
    <section aria-label="Search the Marketplace" className="mb-6 overflow-hidden rounded-xl bg-midnight text-white">
      <div className="px-5 pt-7 pb-6 sm:px-8 sm:pt-9"><h2 className="max-w-2xl text-2xl font-bold sm:text-3xl">{trade ? `${tradeName(trade)} services` : 'What needs doing?'}</h2>{trade && <p className="mt-2 max-w-prose text-slate-200">{TRADE_GUIDE[trade]?.about}</p>}
        <div className="mt-5"><BigSearch key={get('q')} value={get('q')} onSearch={q => set({ q })} /></div></div>
      <ul className="grid grid-cols-3 gap-px lg:grid-cols-6">{Object.keys(TRADE_GUIDE).map(id => { const Icon = TRADE_ICONS[id]!; const on = id === trade; return <li key={id}><button type="button" aria-pressed={on} className="group relative block h-24 w-full cursor-pointer overflow-hidden text-left focus-visible:z-10 focus-visible:-outline-offset-4 sm:h-32" onClick={() => set({ trade: on ? '' : id, service: '' })}>
        <Photo id={TRADE_PHOTO[id]!} alt="" sizes="(min-width: 1024px) 16vw, 33vw" className="absolute inset-0 size-full" /><span aria-hidden className={`absolute inset-0 ${on ? 'bg-midnight/25' : 'bg-midnight/55 group-hover:bg-midnight/35'}`} /><span className={`absolute inset-x-0 bottom-0 flex items-center gap-2 px-3 py-2 text-sm font-semibold lg:max-xl:px-2 lg:max-xl:text-xs ${on ? 'bg-white text-midnight' : 'bg-midnight/80'}`}><Icon size={16} aria-hidden className="shrink-0 max-sm:hidden" />{tradeName(id)}</span></button></li>; })}</ul></section>
    <div className="mb-4 flex flex-wrap items-end justify-between gap-4"><Segments label="What to look for" value={businesses ? 'businesses' : 'services'} options={[['services', 'Services'], ['businesses', 'Businesses']]} onChange={v => set({ show: v === 'businesses' ? v : '', service: '', pricing: '', availability: '', saved: '' })} />
      {[...params].some(([k]) => k !== 'show') && <button type="button" className="link text-sm" onClick={() => set({ q: '', trade: '', service: '', pricing: '', area: '', availability: '', saved: '' })}>Clear search and filters</button>}</div>
    {businesses ? <Businesses /> : <Services />}<PhotoNote /></>;
}
function BigSearch({ value, onSearch }: { value: string; onSearch: (q: string) => void }) {
  const [text, setText] = useState(value);
  return <form role="search" aria-label="Marketplace" className="flex max-w-3xl gap-2" onSubmit={e => { e.preventDefault(); onSearch(text.trim()); }}><div className="relative min-w-0 flex-1"><Search size={20} aria-hidden className="absolute top-3.5 left-4 text-slate-600" /><input type="search" aria-label="Search services and businesses" placeholder="Leaking tap, EV charger, a business name" className="h-12 w-full rounded-md border-0 bg-white pr-3 pl-12 text-base text-midnight placeholder:text-slate-600" value={text} onChange={e => setText(e.target.value)} /></div><button className="btn min-h-12 rounded-md! hover:bg-white! hover:text-midnight!">Search</button></form>;
}
function Services() {
  const { path } = useBusiness();
  const { get, set, params } = useFilters();
  const query = new URLSearchParams([...params].filter(([k]) => ['q', 'trade', 'service', 'pricing', 'area', 'page'].includes(k)));
  const state = useApi<Page<ListingCard>>(path(`/marketplace/services?${query}`));
  const trade = get('trade');
  return <><div className="grid gap-3 sm:grid-cols-3"><SelectField label="Kind of work" value={get('service')} disabled={!trade} onChange={e => set({ service: e.target.value })}><option value="">{trade ? 'All' : 'Choose an industry first'}</option>{TRADE_GUIDE[trade]?.services.map(s => <option key={s}>{s}</option>)}</SelectField>
    <SelectField label="Price" value={get('pricing')} onChange={e => set({ pricing: e.target.value })}><option value="">Any</option>{PRICINGS.map(p => <option key={p} value={p}>{PRICING_LABEL[p]}</option>)}</SelectField>
    <SearchBox label="Area" value={get('area')} onSearch={area => set({ area })} /></div>
    <Loaded state={state} what="services">{data => <><p role="status" className="mt-5 mb-1 text-sm text-slate-600">{data.total} {data.total === 1 ? 'service' : 'services'}</p>
      {data.items.length ? <ul className="divide-y divide-slate-300 border-y border-slate-300">{data.items.map(l => <li key={l.id}><ServiceRow l={l} /></li>)}</ul> : <NothingFound what="services" filtered={params.size > 0} />}
      <Pagination {...data} onPage={page => set({ page: String(page) })} /></>}</Loaded></>;
}
/** Also the Network's directory. */
export function Businesses({ searchable, action }: { searchable?: boolean; action?: (b: BusinessCard, reload: () => void) => ReactNode }) {
  const { path } = useBusiness();
  const { get, set, params } = useFilters();
  const query = new URLSearchParams([...params].filter(([k]) => ['q', 'trade', 'area', 'availability', 'saved', 'page'].includes(k)));
  const state = useApi<Page<BusinessCard>>(path(`/marketplace/businesses?${query}`));
  return <><div className={`grid gap-3 sm:grid-cols-2 ${searchable ? 'lg:grid-cols-5' : 'sm:grid-cols-3'}`}>{searchable && <><SearchBox label="Search businesses" value={get('q')} onSearch={q => set({ q })} /><SelectField label="Industry" value={get('trade')} onChange={e => set({ trade: e.target.value })}><option value="">All</option><TradeOptions /></SelectField></>}
    <SelectField label="Availability" value={get('availability')} onChange={e => set({ availability: e.target.value })}><option value="">Any</option>{AVAILABILITY.map(a => <option key={a} value={a}>{OPEN_LABEL[a]}</option>)}</SelectField>
    <SearchBox label="Area" value={get('area')} onSearch={area => set({ area })} /><SelectField label="Show" value={get('saved')} onChange={e => set({ saved: e.target.value })}><option value="">All businesses</option><option value="1">Saved by me</option></SelectField></div>
    <Loaded state={state} what="businesses">{data => <><p role="status" className="mt-5 mb-1 text-sm text-slate-600">{data.total} {data.total === 1 ? 'business' : 'businesses'}</p>
      {data.items.length ? <ul className="divide-y divide-slate-300 border-y border-slate-300">{data.items.map(b => <li key={b.id}><BusinessRow b={b} end={<>{action?.(b, state.reload)}{!b.mine && <SaveButton b={b} onDone={state.reload} />}</>} /></li>)}</ul> : <NothingFound what="businesses" filtered={params.size > 0} />}
      <Pagination {...data} onPage={page => set({ page: String(page) })} /></>}</Loaded></>;
}
function NothingFound({ what, filtered }: { what: string; filtered: boolean }) {
  const { owner } = useBusiness();
  return <div className="card mt-3"><EmptyState icon={Store} title={filtered ? `No ${what} match` : 'Nobody is here yet'} action={!filtered && owner && <Link className="button" to="/app/settings?section=sample">Add sample data</Link>}>{filtered ? 'Use fewer words, another area, or clear the filters.' : 'Sample data brings twelve fictional businesses from six industries, with services you can request.'}</EmptyState></div>;
}

/* One service, and asking for it */
export function Service() {
  const { path, owner } = useBusiness();
  const { serviceId } = useParams();
  const state = useApi<ListingCard>(path(`/marketplace/services/${serviceId}`));
  const [sent, setSent] = useState(false);
  return <Loaded state={state} what="the service">{l => <>
    <Link className="mb-4 inline-flex min-h-6 items-center gap-2 text-sm font-semibold underline-offset-4 hover:underline" to={`/app/marketplace?trade=${l.trade_id}`}><ArrowLeft size={16} aria-hidden />{tradeName(l.trade_id)} services</Link>
    <div className="grid items-start gap-6 lg:grid-cols-[1.35fr_1fr]"><article className="card overflow-hidden"><Picture id={l.picture} trade={l.trade_id} sizes="(min-width: 1024px) 50vw, 100vw" className="h-56 w-full sm:h-80" />
      <div className="p-5 sm:p-7"><h1 className="text-2xl font-bold break-words sm:text-3xl">{l.title}</h1><p className="mt-2 flex flex-wrap items-center gap-2"><Link className="link" to={`/app/marketplace/businesses/${l.business_id}`}>{l.business_name}</Link><FictionalTag show={l.fictional} /></p>
        <p className="mt-5 max-w-prose whitespace-pre-line">{l.description}</p>
        <dl className="mt-6 grid gap-x-8 gap-y-4 border-t border-slate-200 pt-5 text-sm sm:grid-cols-2">{([['Price', <span className="text-lg font-bold">{priceText(l)}</span>], ['Kind of work', l.service], ['Area', l.area || 'Ask the business'], ['When', <>{l.availability && <span className="block">{l.availability}</span>}<OpenLabel value={l.business_availability} /></>]] as const).map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="mt-0.5 font-medium">{v}</dd></div>)}</dl></div></article>
      <Panel title={sent ? 'Request sent' : 'Ask for an appointment'}>{sent ? <Sent l={l} again={() => setSent(false)} /> : !owner ? <p className="text-sm text-slate-600">Only the owner can send a request.</p> : l.business_availability === 'full' ? <p className="text-sm">{l.business_name} is not taking new work right now.</p> : <AskForm l={l} onSent={() => setSent(true)} />}</Panel></div><PhotoNote /></>}</Loaded>;
}
const Sent = ({ l, again }: { l: ListingCard; again: () => void }) => <div className="space-y-4 text-sm"><p className="flex gap-3"><CircleCheck size={20} aria-hidden className="shrink-0 text-emerald-brand" /><span>{l.business_name} now has to accept or decline. Nothing is booked until then.</span></p>
  <div className="flex flex-wrap gap-2"><Link className="button" to={`/app/marketplace/requests${l.mine ? '' : '?show=sent'}`}>{l.mine ? 'Open my requests' : 'See the request'}</Link><button type="button" className="button-quiet" onClick={again}>Send another</button></div></div>;
function AskForm({ l, onSent }: { l: ListingCard; onSent: () => void }) {
  const { path, today } = useBusiness();
  const { busy, error, run } = useAction();
  const [f, setF] = useState({ customer: DEMO_CUSTOMERS[0].name as string, description: '', area: '', date: '', time: '' });
  const field = (k: keyof typeof f) => ({ value: f[k], error: error?.field === k && error.message, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  return <form className="space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path(`/marketplace/services/${l.id}/request`), { ...f, date: f.date || null, time: f.time || null }); onSent(); }); }}>
    <p className="notice"><strong>This is a demonstration.</strong> The customer is invented. Do not enter a real person’s details.</p>
    <SelectField label="Fictional customer" {...field('customer')}>{DEMO_CUSTOMERS.map(c => <option key={c.name}>{c.name}</option>)}</SelectField>
    <TextArea label="What needs doing" required rows={4} maxLength={1000} hint="Made-up details only. No phone number or street address." {...field('description')} />
    <TextField label="General area" required maxLength={80} placeholder="A district, not an address" {...field('area')} />
    <div className="grid grid-cols-2 gap-3"><TextField label="Preferred date" type="date" min={today} {...field('date')} /><TextField label="Time" type="time" {...field('time')} /></div>
    {error && !error.field && <FormError error={error} />}<button className="button w-full" disabled={busy}>{busy ? 'Sending…' : 'Send request'}</button></form>;
}

/* Requests */
/** The same sum everywhere a commission is mentioned. */
export const CommissionSum = ({ cents, currency }: { cents: number; currency: string }) => { const m = commissionOn(cents); return <div className="text-sm"><dl>{([['Service price', m.gross, ''], ['TradeGrid commission, 5%', -m.commission, ''], ['You receive', m.net, 'border-t border-slate-300 font-bold']] as const).map(([k, v, style]) => <div key={k} className={`flex justify-between gap-4 py-1.5 ${style}`}><dt>{k}</dt><dd className="whitespace-nowrap tabular-nums">{v < 0 ? '−' : ''}{exact(Math.abs(v), currency)}</dd></div>)}</dl><p className="mt-1 text-xs text-slate-600">Before any other costs that apply. A calculation only: no payment is taken.</p></div>; };
export function MarketplaceRequests() {
  const { path } = useBusiness();
  const { get, set } = useFilters();
  const state = useApi<ServiceRequests>(path('/marketplace/requests'));
  const sent = get('show') === 'sent';
  return <><Header /><Loaded state={state} what="requests">{data => { const rows = sent ? data.sent : data.received; return <>
    <div className="mb-4"><Segments label="Which requests" value={sent ? 'sent' : 'received'} options={[['received', `For my business (${data.received.length})`], ['sent', `Sent to others (${data.sent.length})`]]} onChange={v => set({ show: v === 'sent' ? v : '' })} /></div>
    {rows.length ? <ul className="space-y-4">{rows.map(r => <li key={r.id}><RequestItem r={r} sent={sent} reload={state.reload} /></li>)}</ul>
      : <div className="card"><EmptyState icon={Inbox} title={sent ? 'You have not asked anyone yet' : 'No requests yet'} action={<Link className="button-quiet" to={sent ? '/app/marketplace' : '/app/marketplace/listings'}>{sent ? 'Find a service' : 'See my services'}</Link>}>{sent ? 'Choose a service, ask for a time, and follow the answer here.' : 'When a fictional customer asks for one of your services, you accept or decline it here.'}</EmptyState></div>}</>; }}</Loaded></>;
}
function RequestItem({ r, sent, reload }: { r: ServiceRequest; sent: boolean; reload: () => void }) {
  const { owner, timezone } = useBusiness();
  const accept = useOpen<'me' | 'them'>();
  const answer = `/marketplace/requests/${r.id}/answer`;
  return <article aria-label={`${r.listing_title} for ${r.customer_name}`} className="card grid gap-5 p-5 md:grid-cols-[1fr_19rem]"><div className="min-w-0">
    <div className="flex flex-wrap items-center gap-2"><h2 className="font-semibold">{r.listing_title}</h2><StateTag state={r.status} /></div>
    <p className="mt-0.5 text-sm text-slate-600">{r.customer_name}{sent && <> to <Link className="underline underline-offset-4" to={`/app/marketplace/businesses/${r.business_id}`}>{r.business_name}</Link></>}, {dayAndTime(r.created_at, timezone)}</p>
    <p className="mt-3 max-w-prose text-sm">{r.description}</p>
    <dl className="mt-3 flex flex-wrap gap-x-8 gap-y-2 text-sm"><div><dt className="text-slate-600">Wanted</dt><dd className="font-medium">{r.preferred ? slotLabel(r.preferred) : 'Any time'}</dd></div><div><dt className="text-slate-600">Area</dt><dd className="font-medium">{r.area}</dd></div><div><dt className="text-slate-600">Price</dt><dd className="font-medium">{priceText({ pricing: r.pricing, price_cents: r.quoted_cents, currency: r.currency })}</dd></div></dl>
    {owner && !sent && <div className="mt-4 flex flex-wrap items-center gap-2">{r.status === 'requested' ? <><button type="button" className="button" onClick={() => accept.show('me')}>Accept</button><Act to={answer} body={{ status: 'declined' }} done="Request declined" onDone={reload}>Decline</Act></>
      : r.job_id ? <Link className="button-quiet" to={`/app/jobs/${r.job_id}`}>Open job</Link> : r.status === 'accepted' && <Link className="button" to={`/app/jobs/new?request=${encodeURIComponent(r.request_id)}`}>Create job</Link>}</div>}
    {owner && sent && r.status === 'requested' && <><div className="mt-4"><Act to={`/marketplace/requests/${r.id}/withdraw`} done="Request withdrawn" onDone={reload}>Withdraw</Act></div>
      {r.fictional ? <OtherSide name={r.business_name}><button type="button" className="button-quiet" onClick={() => accept.show('them')}>Accept as {r.business_name}</button><Act to={answer + as(r.business_id)} body={{ status: 'declined' }} done="Request declined" onDone={reload}>Decline</Act></OtherSide> : null}</>}
    {accept.open && <AcceptDialog r={r} to={answer + (accept.open === 'them' ? as(r.business_id) : '')} onClose={accept.close} onDone={() => { accept.close(); reload(); }} />}</div>
    {r.money && <div className="self-start border-t border-slate-200 pt-4 md:border-t-0 md:border-l md:pt-0 md:pl-5"><CommissionSum cents={r.money.gross} currency={r.currency} /></div>}</article>;
}
function AcceptDialog({ r, to, onClose, onDone }: { r: ServiceRequest; to: string; onClose: () => void; onDone: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const [amount, setAmount] = useState(r.quoted_cents === null ? '' : (r.quoted_cents / 100).toFixed(2));
  const cents = r.pricing === 'fixed' ? r.quoted_cents : toCents(amount);
  const bad = amount.trim() !== '' && cents === null;
  return <Dialog title="Accept this request?" onClose={onClose}><form className="mt-3 space-y-4 text-sm" onSubmit={e => { e.preventDefault(); if (!bad) void run(async () => { await api(path(to), { status: 'accepted', amountCents: r.pricing === 'fixed' ? null : cents }); toast('Request accepted'); onDone(); }); }}>
    {r.pricing !== 'fixed' && <TextField label={`Agreed price (${r.currency})`} optional={r.pricing === 'quote'} inputMode="decimal" value={amount} error={bad ? 'Enter an amount such as 250 or 250.50' : error?.field === 'amountCents' && error.message} onChange={e => setAmount(e.target.value)} />}
    {cents !== null ? <CommissionSum cents={cents} currency={r.currency} /> : <p className="text-slate-600">Without a price, no commission can be calculated.</p>}
    {error && !error.field && <FormError error={error} />}<div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={onClose}>Go back</button><button className="button" disabled={busy}>Accept request</button></div></form></Dialog>;
}

/* My services */
export function Listings() {
  const { path, owner } = useBusiness();
  const state = useApi<Listing[]>(path('/marketplace/listings'));
  const [show, setShow] = useState<ListingStatus | 'all'>('all');
  return <><Header>{owner && <Link className="button" to="/app/marketplace/listings/new"><Plus size={16} aria-hidden />New service</Link>}</Header>
    <Loaded state={state} what="your services">{items => { const rows = items.filter(l => (show === 'all' ? l.status !== 'archived' : l.status === show)); return items.length ? <>
      <div className="mb-4"><Segments label="Filter by status" value={show} options={[['all', 'All'], ...LISTING_STATUSES.map(s => [s, { draft: 'Drafts', active: 'Active', inactive: 'Inactive', archived: 'Archived' }[s]] as const)]} onChange={setShow} /></div>
      {rows.length ? <ul className="divide-y divide-slate-300 border-y border-slate-300">{rows.map(l => <li key={l.id} className="flex flex-col gap-4 py-4 sm:flex-row sm:items-center"><Picture id={l.picture} trade={l.trade_id} sizes="8rem" className="h-20 w-32 shrink-0 rounded-md" />
        <div className="min-w-0 flex-1"><h2 className="flex flex-wrap items-center gap-2 font-semibold"><Link className="py-0.5 underline-offset-4 hover:underline" to={l.status === 'active' || !owner ? `/app/marketplace/services/${l.id}` : `/app/marketplace/listings/${l.id}`}>{l.title}</Link><StateTag state={l.status} /><SampleTag show={l.sample} /></h2><p className="mt-1 text-sm text-slate-600">{[l.service, l.area].filter(Boolean).join(', ')}</p><p className="mt-1 text-sm font-semibold">{priceText(l)}</p></div>
        {owner && <div className="flex flex-wrap gap-2"><Link className="button-quiet" to={`/app/marketplace/listings/${l.id}`} aria-label={`Edit ${l.title}`}>Edit</Link><StatusActions l={l} reload={state.reload} /></div>}</li>)}</ul> : <div className="card"><EmptyState icon={Store} title="None with this status" /></div>}</>
      : <div className="card"><EmptyState icon={Store} title="Offer your first service" action={owner && <Link className="button" to="/app/marketplace/listings/new">New service</Link>}>Describe one thing you do, with a price or a quote. It starts as a draft only you can see.</EmptyState></div>; }}</Loaded></>;
}
function StatusActions({ l, reload }: { l: Listing; reload: () => void }) {
  const to = (status: ListingStatus, label: string, done: string) => <Act to={`/marketplace/listings/${l.id}/status`} body={{ status }} done={done} onDone={reload}>{label}</Act>;
  return l.status === 'archived' ? to('draft', 'Restore', 'Restored as a draft') : <>{l.status === 'active' ? to('inactive', 'Pause', 'Service paused') : to('active', 'Activate', 'Service is active in this demonstration')}{to('archived', 'Archive', 'Service archived')}</>;
}
export function ListingEditor() {
  const { path, info, currency } = useBusiness();
  const { listingId } = useParams();
  const profile = useApi<OwnProfile>(path('/marketplace/profile'));
  const list = useApi<Listing[]>(path('/marketplace/listings'));
  const own = list.data?.find(l => l.id === listingId);
  return <><PageHeader title={listingId ? 'Edit service' : 'New service'} intro="Nothing here is published outside staging." />
    <Loaded state={{ ...list, error: list.error ?? profile.error, data: list.data && profile.data ? list.data : undefined }} what="the service">{() => (listingId && !own ? <p className="notice">This service no longer exists. <Link className="link" to="/app/marketplace/listings">See my services</Link></p>
      : <ListingForm key={listingId ?? 'new'} own={own} profile={profile.data!} initial={own ? { title: own.title, description: own.description, tradeId: own.trade_id, service: own.service, picture: own.picture, area: own.area, pricing: own.pricing, priceCents: own.price_cents, availability: own.availability } : { title: '', description: '', tradeId: info.workspace.trade_id, service: TRADE_GUIDE[info.workspace.trade_id]!.services[0]!, picture: null, area: profile.data!.profile.areas[0] ?? '', pricing: 'fixed', priceCents: null, availability: '' }} currency={own?.currency ?? currency} />)}</Loaded></>;
}
function ListingForm({ own, profile, initial, currency }: { own?: Listing; profile: OwnProfile; initial: ListingInput; currency: string }) {
  const { path } = useBusiness();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const [f, setF] = useState(initial);
  const [price, setPrice] = useState(initial.priceCents === null ? '' : (initial.priceCents / 100).toFixed(2));
  const cents = f.pricing === 'quote' ? null : toCents(price);
  const text = (k: 'title' | 'description' | 'area' | 'availability') => ({ value: f[k], error: error?.field === k && error.message, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => {
    await api(path(`/marketplace/listings${own ? `/${own.id}` : ''}`), { ...f, priceCents: cents }, own ? 'PUT' : 'POST');
    toast(own ? 'Service saved' : 'Draft saved'); navigate('/app/marketplace/listings');
  }); };
  return <div className="grid items-start gap-6 xl:grid-cols-[1.2fr_1fr]"><form className="card space-y-5 p-5" onSubmit={save}>
    <TextField label="Service name" required maxLength={80} {...text('title')} /><TextArea label="Description" required rows={4} maxLength={1000} hint="What is included. No phone number, email or street address." {...text('description')} />
    <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Industry" value={f.tradeId} onChange={e => setF({ ...f, tradeId: e.target.value, service: TRADE_GUIDE[e.target.value]!.services[0]!, picture: null })}><TradeOptions /></SelectField><SelectField label="Kind of work" value={f.service} onChange={e => setF({ ...f, service: e.target.value })}>{TRADE_GUIDE[f.tradeId]?.services.map(s => <option key={s}>{s}</option>)}</SelectField></div>
    <PictureChoice trade={f.tradeId} value={f.picture} onChange={picture => setF({ ...f, picture })} />
    <div className="grid gap-4 sm:grid-cols-2"><SelectField label="Pricing" value={f.pricing} onChange={e => setF({ ...f, pricing: e.target.value as Pricing })}>{PRICINGS.map(p => <option key={p} value={p}>{PRICING_LABEL[p]}</option>)}</SelectField>{f.pricing !== 'quote' && <TextField label={`Price (${currency})`} required inputMode="decimal" value={price} error={error?.field === 'priceCents' && (cents === null ? 'Enter an amount such as 250 or 250.50' : error.message)} onChange={e => setPrice(e.target.value)} />}</div>
    <div className="grid gap-4 sm:grid-cols-2"><TextField label="Service area" maxLength={120} hint="A district or town." {...text('area')} /><TextField label="Availability" optional maxLength={120} placeholder="Weekdays, same week" {...text('availability')} /></div>
    {error && !['title', 'description', 'area', 'availability', 'priceCents'].includes(error.field ?? '') && <FormError error={error} />}<div className="flex gap-2"><button className="button" disabled={busy}>{own ? 'Save changes' : 'Save draft'}</button><Link className="button-quiet" to="/app/marketplace/listings">Cancel</Link></div></form>
    <div className="space-y-5 xl:sticky xl:top-20"><Panel title="How customers see it"><div className="-my-2"><ServiceRow preview l={{ ...f, id: '', trade_id: f.tradeId, title: f.title || 'Service name', description: f.description || 'Your description', price_cents: cents, currency, sample: 0, business_id: '', business_name: profile.profile.name, mine: 0, fictional: 0, business_availability: profile.profile.availability }} /></div></Panel>
      {cents !== null && f.pricing !== 'quote' && <Panel title="What you would receive"><CommissionSum cents={cents} currency={currency} /></Panel>}</div></div>;
}
export function PictureChoice({ trade, value, onChange, label = 'Picture' }: { trade: string; value: string | null; onChange: (id: string | null) => void; label?: string }) {
  return <fieldset><legend className="label mb-1.5">{label} <span className="font-normal text-slate-600">(optional)</span></legend><div className="flex flex-wrap gap-2">{[null, ...(LISTING_PICTURES[trade] ?? [])].map(id => <button key={id ?? 'none'} type="button" aria-pressed={value === id} aria-label={id ? PHOTOS[id as PhotoId].alt : 'No picture'} className={`cursor-pointer overflow-hidden rounded-md border-[3px] ${value === id ? 'border-emerald-brand' : 'border-transparent hover:border-slate-400'}`} onClick={() => onChange(id)}><Picture id={id} trade={trade} sizes="7rem" className="h-16 w-24" /></button>)}</div><p className="mt-1 text-sm text-slate-600">From TradeGrid’s credited photographs. Company and customer photos are never offered here.</p></fieldset>;
}
