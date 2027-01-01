import { useEffect, useState, type ReactNode } from 'react';
import { Link, useLocation, useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { ArrowLeft, HardHat, MessageSquareText, Plus, Send, Share2, UsersRound } from 'lucide-react';
import { TRADE_GUIDE, type BusinessCard, type Conversation, type ConversationRow, type NetworkInfo, type OpportunityInput, type OpportunityRow, type OwnProfile, type Page, type ReferralRow, type RequestRow } from '@tradegrid/shared';
import { useBusiness } from './business';
import { ConnectButton } from './BusinessProfile';
import { dateLabel, dayAndTime, money, toCents } from './format';
import { useFilters } from './Jobs';
import { Businesses } from './Marketplace';
import { api, useAction, useApi } from './session';
import { Dialog, EmptyState, FormError, Loaded, Panel, PanelLink, SelectField, TextArea, TextField, toast } from './ui';
import { Act, as, BusinessRow, ConnectHeader, FictionalTag, LogoMark, OtherSide, StateTag, TradeOptions, tradeName, useOpen } from './connectParts';

const Header = ({ children }: { children?: ReactNode }) => <ConnectHeader title="Network" intro="Trades who know each other’s work, pass on jobs and share the big ones. Every business you meet here is fictional or another staging account."
  links={[['/app/network', 'Overview', true], ['/app/network/businesses', 'Find businesses'], ['/app/network/opportunities', 'Opportunities'], ['/app/network/referrals', 'Referrals'], ['/app/network/messages', 'Messages']]}>{children}</ConnectHeader>;
const SHORT = { month: 'short', day: 'numeric' } as const;
const message = (id: string) => `/app/network/messages?to=${encodeURIComponent(id)}`;

/* Overview */
export function Network() {
  const { path, owner } = useBusiness();
  const state = useApi<NetworkInfo>(path('/network'));
  const profile = useApi<OwnProfile>(path('/marketplace/profile'));
  return <><Header /><Loaded state={state} what="your network">{d => {
    const of = (r: string) => d.connections.filter(x => x.relation === r);
    const [received, sent, connected] = [of('received'), of('sent'), of('connected')];
    const change = (id: string, action: string, label: string, done: string, className?: string) => <Act to={`/network/connections/${id}`} body={{ action }} done={done} onDone={state.reload} className={className}>{label}</Act>;
    return <>
      {profile.data && !profile.data.saved && owner && <p className="notice mb-5">Others need to know who you are. <Link className="link" to="/app/marketplace/profile">Write your public profile</Link> before you connect.</p>}
      <section aria-label="Waiting for you" className="mb-6 grid gap-px overflow-hidden rounded-xl bg-slate-600 text-white sm:grid-cols-4">{([['/app/network', received.length, 'connection request'], ['/app/network/referrals', d.waiting.referrals, 'referral'], ['/app/network/opportunities?show=mine', d.waiting.interests, 'answer to your work', 'answers to your work'], ['/app/network/messages', d.waiting.messages, 'unread message']] as const).map(([to, n, one, many]) => <Link key={one} to={to} className="bg-midnight px-5 py-4 hover:bg-slate-700 focus-visible:-outline-offset-4 max-sm:flex max-sm:items-baseline max-sm:gap-3"><span className={`text-3xl font-bold tabular-nums max-sm:w-8 max-sm:text-2xl ${n ? '' : 'text-slate-400'}`}>{n}</span><span className="text-sm text-slate-200 sm:mt-1 sm:block">{n === 1 ? one : many ?? `${one}s`}{n ? ' waiting' : ''}</span></Link>)}</section>
      <div className="grid items-start gap-6 xl:grid-cols-[1.6fr_1fr]"><div className="min-w-0 space-y-6">
        {received.length > 0 && <Panel title="They want to connect" flush><ul className="divide-y divide-slate-200 px-5">{received.map(x => <li key={x.id}><BusinessRow b={x.business} note={x.note && `“${x.note}”`} end={owner && <>{change(x.id, 'accept', 'Accept', 'You are connected', 'button')}{change(x.id, 'decline', 'Decline', 'Request declined')}</>} /></li>)}</ul></Panel>}
        <Panel title={`Your connections (${connected.length})`} flush>{connected.length ? <ul className="divide-y divide-slate-200 px-5">{connected.map(x => <li key={x.id}><BusinessRow b={x.business} end={owner && <><Link className="button-quiet" to={message(x.business.id)}>Message</Link><Link className="button-quiet" to={`/app/network/referrals?new=${encodeURIComponent(x.business.id)}`}>Refer work</Link>{change(x.id, 'remove', 'Remove', 'Connection removed')}</>} /></li>)}</ul> : <EmptyState icon={UsersRound} title="No connections yet" action={<Link className="button-quiet" to="/app/network/businesses">Find businesses</Link>}>Connect with a trade you would trust with your own customer.</EmptyState>}</Panel>
        {sent.length > 0 && <Panel title="Waiting for their answer" flush><ul className="divide-y divide-slate-200 px-5">{sent.map(x => <li key={x.id} className="pb-4"><BusinessRow b={x.business} end={owner && change(x.id, 'withdraw', 'Withdraw', 'Request withdrawn')} />{owner && x.business.fictional ? <OtherSide name={x.business.name}><Act to={`/network/connections/${x.id}${as(x.business.id)}`} body={{ action: 'accept' }} done="You are connected" onDone={state.reload}>Accept</Act><Act to={`/network/connections/${x.id}${as(x.business.id)}`} body={{ action: 'decline' }} done="Request declined" onDone={state.reload}>Decline</Act></OtherSide> : null}</li>)}</ul></Panel>}</div>
        <div className="min-w-0 space-y-6"><Panel title="You may want to know" flush action={<PanelLink to="/app/network/businesses">See everyone</PanelLink>}>{d.suggestions.length ? <ul className="divide-y divide-slate-200">{d.suggestions.map(b => <li key={b.id} className="flex items-start gap-3 px-5 py-4"><LogoMark trade={b.tradeId} className="size-10" /><div className="min-w-0 flex-1 text-sm"><p className="flex flex-wrap items-center gap-2 font-semibold"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/marketplace/businesses/${b.id}`}>{b.name}</Link><FictionalTag show={b.fictional} /></p><p className="text-slate-600">{tradeName(b.tradeId)}</p><p className="mt-0.5">{b.reason}</p>{owner && <div className="mt-2"><ConnectButton b={b} onDone={state.reload} /></div>}</div></li>)}</ul> : <EmptyState icon={UsersRound} title="No suggestions right now" />}</Panel>
          <Panel title="By trade"><ul className="grid grid-cols-2 gap-x-4 gap-y-1 text-sm">{Object.entries(TRADE_GUIDE).map(([id, t]) => <li key={id}><Link className="flex min-h-10 items-center underline-offset-4 hover:underline" to={`/app/network/businesses?trade=${id}`}>{t.name}</Link></li>)}</ul></Panel>
          {d.blocked.length > 0 && <Panel title="Blocked" flush><ul className="divide-y divide-slate-200">{d.blocked.map(b => <li key={b.id} className="flex items-center justify-between gap-3 px-5 py-3 text-sm">{b.name}{owner && <Act to={`/network/blocks/${b.id}`} method="PUT" body={{ blocked: false }} done="Business unblocked" onDone={state.reload}>Unblock</Act>}</li>)}</ul></Panel>}</div></div></>; }}</Loaded></>;
}
export const NetworkBusinesses = () => { const { owner } = useBusiness(); return <><Header /><h2 className="sr-only">Businesses</h2><Businesses searchable action={(b, reload) => owner && <ConnectButton b={b} onDone={reload} />} /></>; };

/* Opportunities */
const budget = (o: OpportunityRow) => (o.budget_min_cents === null ? 'Not given' : o.budget_max_cents === o.budget_min_cents ? money(o.budget_min_cents, o.currency) : `${money(o.budget_min_cents, o.currency)} to ${money(o.budget_max_cents!, o.currency)}`);
const dates = (o: OpportunityRow) => (o.start_date ? `${dateLabel(o.start_date, SHORT)}${o.end_date && o.end_date !== o.start_date ? ` to ${dateLabel(o.end_date, SHORT)}` : ''}` : 'Flexible');
export const WorkFacts = ({ o }: { o: OpportunityRow }) => <dl className="mt-2 flex flex-wrap gap-x-8 gap-y-2 text-sm">{[['Trade', tradeName(o.trade_id)], ['Area', o.area], ['Dates', dates(o)], ['Budget', budget(o)]].map(([k, v]) => <div key={k}><dt className="text-slate-600">{k}</dt><dd className="font-medium">{v}</dd></div>)}</dl>;
export function Opportunities() {
  const { path, owner } = useBusiness();
  const { get, set } = useFilters();
  const trade = get('trade');
  const state = useApi<OpportunityRow[]>(path(`/network/opportunities${trade ? `?trade=${encodeURIComponent(trade)}` : ''}`));
  const form = useOpen();
  const { hash } = useLocation();
  const ready = !!state.data;
  useEffect(() => { if (ready && hash) document.getElementById(hash.slice(1))?.scrollIntoView({ block: 'center' }); }, [ready, hash]);
  return <><Header>{owner && <button type="button" className="button" onClick={() => form.show(true)}><Plus size={16} aria-hidden />Post work</button>}</Header>
    <div className="mb-4 grid gap-3 sm:grid-cols-2 lg:grid-cols-4"><SelectField label="Trade needed" value={trade} onChange={e => set({ trade: e.target.value })}><option value="">Any</option><TradeOptions /></SelectField><SelectField label="Posted by" value={get('show')} onChange={e => set({ show: e.target.value })}><option value="">Everyone</option><option value="others">Other businesses</option><option value="mine">My business</option></SelectField></div>
    <Loaded state={state} what="opportunities">{rows => { const shown = rows.filter(o => (get('show') === 'mine' ? o.mine : get('show') === 'others' ? !o.mine : true)); return shown.length ? <ul className="space-y-4">{shown.map(o => <li key={o.id} id={o.id}><Opportunity o={o} reload={state.reload} /></li>)}</ul> : <div className="card"><EmptyState icon={HardHat} title="No work posted here" action={owner && <button type="button" className="button-quiet" onClick={() => form.show(true)}>Post work</button>}>Need another trade for part of a job? Describe it, and businesses can offer themselves.</EmptyState></div>; }}</Loaded>
    {form.open && <PostWork onClose={form.close} onDone={() => { form.close(); state.reload(); }} />}</>;
}
function Opportunity({ o, reload }: { o: OpportunityRow; reload: () => void }) {
  const { owner } = useBusiness();
  const answer = useOpen<BusinessCard | 'me'>();
  const mine = o.my_interest;
  return <article aria-label={o.title} className="card p-5"><div className="grid gap-x-8 gap-y-4 lg:grid-cols-[1fr_19rem]"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><h2 className="text-base font-semibold">{o.title}</h2>{o.status !== 'open' || o.mine ? <StateTag state={o.status} /> : null}</div>
    <p className="mt-0.5 flex flex-wrap items-center gap-2 text-sm text-slate-700">{o.mine ? 'Posted by you' : <><Link className="py-0.5 underline underline-offset-4" to={`/app/marketplace/businesses/${o.business_id}`}>{o.business_name}</Link><FictionalTag show={o.fictional} /></>}</p>
    <p className="mt-3 max-w-prose text-sm whitespace-pre-line">{o.description}</p>{o.requirements && <p className="mt-2 max-w-prose text-sm"><span className="font-semibold">Needed: </span>{o.requirements}</p>}
    {!o.mine && owner && <div className="mt-4">{mine && mine.status !== 'withdrawn' ? <div className="flex flex-wrap items-center gap-3 text-sm"><span>Your answer:</span><StateTag state={mine.status} />{mine.status === 'sent' && o.status === 'open' && <Act to={`/network/interests/${mine.id}`} body={{ status: 'withdrawn' }} done="Answer withdrawn" onDone={reload}>Withdraw</Act>}{mine.status === 'chosen' && <><Link className="button" to="/app/inbox">Open request</Link><Link className="button-quiet" to={message(o.business_id)}>Message</Link></>}</div> : o.status === 'open' && <button type="button" className="button" onClick={() => answer.show('me')}>Offer to do it</button>}
      {mine?.status === 'sent' && o.status === 'open' && o.fictional ? <OtherSide name={o.business_name}><Act to={`/network/interests/${mine.id}${as(o.business_id)}`} body={{ status: 'chosen' }} done="You were chosen" onDone={reload}>Choose my business</Act></OtherSide> : null}</div>}</div>
    <div className="lg:border-l lg:border-slate-200 lg:pl-6 [&_dl]:mt-0 lg:[&_dl]:grid lg:[&_dl]:grid-cols-2"><WorkFacts o={o} /></div></div>
    {o.interests && <div className="mt-4 border-t border-slate-200 pt-4"><h3 className="text-sm font-semibold">{o.interests.length === 0 ? 'Nobody has answered yet' : o.interests.length === 1 ? 'One business answered' : `${o.interests.length} businesses answered`}</h3><ul className="divide-y divide-slate-100">{o.interests.map(i => <li key={i.id} className="flex flex-wrap items-center justify-between gap-3 py-3 text-sm"><div className="min-w-0"><p className="flex flex-wrap items-center gap-2 font-medium"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/marketplace/businesses/${i.business_id}`}>{i.business_name}</Link><FictionalTag show={i.fictional} />{i.status !== 'sent' && <StateTag state={i.status} />}</p><p className="mt-0.5 text-slate-600">{i.note}</p></div>
      {owner && i.status === 'sent' && o.status === 'open' && <div className="flex flex-wrap gap-2"><Act to={`/network/interests/${i.id}`} body={{ status: 'chosen' }} done={`${i.business_name} gets the work`} onDone={reload}>Choose</Act><Act to={`/network/interests/${i.id}`} body={{ status: 'declined' }} done="Answer declined" onDone={reload}>Decline</Act></div>}{owner && i.status === 'chosen' && <Link className="button-quiet" to={message(i.business_id)}>Message</Link>}</li>)}</ul>
      {owner && o.status === 'open' && <div className="mt-2 flex flex-wrap gap-2"><Act to={`/network/opportunities/${o.id}/close`} done="Work closed" onDone={reload}>Close without choosing</Act></div>}{owner && o.status === 'open' && <FictionalAnswer o={o} pick={answer.show} />}</div>}
    {answer.open && <Interest o={o} by={answer.open === 'me' ? null : answer.open} onClose={answer.close} onDone={() => { answer.close(); reload(); }} />}</article>;
}
/** The fictional businesses of the right trade that have not answered yet. */
function FictionalAnswer({ o, pick }: { o: OpportunityRow; pick: (b: BusinessCard) => void }) {
  const { path } = useBusiness();
  const { data } = useApi<Page<BusinessCard>>(path(`/marketplace/businesses?trade=${o.trade_id}`));
  const free = data?.items.filter(b => b.fictional && !o.interests!.some(i => i.business_id === b.id)) ?? [];
  return free.length ? <div className="mt-3 rounded-md border border-dashed border-slate-400 bg-slate-50 p-3 text-sm"><p>To show both sides, answer for a fictional business:</p><div className="mt-2 flex flex-wrap gap-2">{free.map(b => <button key={b.id} type="button" className="button-quiet" onClick={() => pick(b)}>{b.name}</button>)}</div></div> : null;
}
function Interest({ o, by, onClose, onDone }: { o: OpportunityRow; by: BusinessCard | null; onClose: () => void; onDone: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const [note, setNote] = useState('');
  return <Dialog title={by ? `Answer as ${by.name}` : 'Offer to do this work'} onClose={onClose}><form className="mt-3 space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path(`/network/opportunities/${o.id}/interest${by ? as(by.id) : ''}`), { note }); toast('Answer sent'); onDone(); }); }}>
    <p>{by ? 'This is a simulated answer.' : `${o.business_name} sees your public profile and this note.`}</p><TextArea label="Note" required maxLength={500} placeholder="When you are free, and why you fit" value={note} onChange={e => setNote(e.target.value)} /><FormError error={error} /><div className="flex justify-end"><button className="button" disabled={busy}>Send answer</button></div></form></Dialog>;
}
function PostWork({ onClose, onDone }: { onClose: () => void; onDone: () => void }) {
  const { path, currency, today, info } = useBusiness();
  const { busy, error, run } = useAction();
  const [f, setF] = useState({ title: '', tradeId: Object.keys(TRADE_GUIDE).find(t => t !== info.workspace.trade_id)!, description: '', requirements: '', area: '', startDate: '', endDate: '', min: '', max: '' });
  const field = (k: keyof typeof f, name: string = k) => ({ value: f[k], error: error?.field === name && error.message, onChange: (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value }) });
  const [min, max] = [toCents(f.min), toCents(f.max)];
  const wrong = (f.min.trim() !== '' && min === null) || (f.max.trim() !== '' && max === null);
  return <Dialog title="Post work for another trade" onClose={onClose}><form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); if (wrong) return; void run(async () => { await api(path('/network/opportunities'), { title: f.title, tradeId: f.tradeId, description: f.description, requirements: f.requirements, area: f.area, startDate: f.startDate || null, endDate: f.endDate || null, budgetMinCents: min, budgetMaxCents: max } satisfies OpportunityInput); toast('Work posted'); onDone(); }); }}>
    <TextField label="Title" required maxLength={100} placeholder="Electrician for a kitchen renovation" {...field('title')} /><SelectField label="Trade needed" {...field('tradeId')}><TradeOptions /></SelectField>
    <TextArea label="What needs doing" required maxLength={2000} hint="No customer name, phone number or address." {...field('description')} /><TextArea label="Requirements" optional rows={2} maxLength={1000} {...field('requirements')} /><TextField label="General area" required maxLength={80} {...field('area')} />
    <div className="grid grid-cols-2 gap-3"><TextField label="From" optional type="date" min={today} {...field('startDate')} /><TextField label="Until" optional type="date" min={f.startDate || today} {...field('endDate')} /><TextField label={`Budget from (${currency})`} optional inputMode="decimal" {...field('min', 'budgetMinCents')} /><TextField label="Budget to" optional inputMode="decimal" {...field('max', 'budgetMaxCents')} /></div>
    {wrong && <p role="alert" className="text-sm font-medium text-red-800">Enter the budget as amounts such as 1500 or 1500.50</p>}{error && !error.field && <FormError error={error} />}<div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={onClose}>Go back</button><button className="button" disabled={busy}>Post work</button></div></form></Dialog>;
}

/* Referrals */
export function Referrals() {
  const { path, owner, timezone } = useBusiness();
  const [params, setParams] = useSearchParams();
  const state = useApi<ReferralRow[]>(path('/network/referrals'));
  const open = params.has('new') || params.has('request');
  const close = () => setParams({}, { replace: true });
  const act = (r: ReferralRow, action: string, label: string, done: string, className?: string, by = '') => <Act to={`/network/referrals/${r.id}${by}`} body={{ action }} done={done} onDone={state.reload} className={className}>{label}</Act>;
  const item = (r: ReferralRow) => <li key={r.id}><article aria-label={`Referral ${r.direction === 'in' ? 'from' : 'to'} ${r.business_name}`} className="px-5 py-4 text-sm"><div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{r.direction === 'in' ? 'From ' : 'To '}<Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/marketplace/businesses/${r.business_id}`}>{r.business_name}</Link></h3><FictionalTag show={r.fictional} />{r.status === 'draft' ? <span className="tag bg-amber-100 text-amber-900">Needs the owner’s approval</span> : <StateTag state={r.status} />}</div>
    <p className="mt-2 max-w-prose">{r.summary}</p><p className="mt-1 text-slate-600">{tradeName(r.trade_id)}, {r.area}. {dayAndTime(r.created_at, timezone)}</p>
    {owner && <div className="mt-3 flex flex-wrap gap-2">{r.status === 'draft' && <>{act(r, 'send', 'Approve and send', 'Referral sent', 'button')}{act(r, 'withdraw', 'Discard', 'Referral discarded')}</>}
      {r.status === 'sent' && (r.direction === 'in' ? <>{act(r, 'accept', 'Accept', 'Referral accepted. It waits in your requests.', 'button')}{act(r, 'decline', 'Decline', 'Referral declined')}</> : act(r, 'withdraw', 'Withdraw', 'Referral withdrawn'))}
      {r.status === 'accepted' && <>{r.job_id ? <Link className="button-quiet" to={`/app/jobs/${r.job_id}`}>Open job</Link> : r.request_id && <Link className="button" to={`/app/jobs/new?request=${encodeURIComponent(r.request_id)}`}>Create job</Link>}<Link className="button-quiet" to={message(r.business_id)}>Message</Link></>}</div>}
    {owner && r.direction === 'out' && r.status === 'sent' && r.fictional ? <OtherSide name={r.business_name}>{act(r, 'accept', 'Accept', 'Referral accepted', undefined, as(r.business_id))}{act(r, 'decline', 'Decline', 'Referral declined', undefined, as(r.business_id))}</OtherSide> : null}</article></li>;
  return <><Header><Link className="button" to="?new="><Plus size={16} aria-hidden />New referral</Link></Header>
    <Loaded state={state} what="referrals">{rows => <div className="grid items-start gap-6 lg:grid-cols-2">{([['in', 'Sent to you', 'No referrals yet', 'When another business passes work to you, you decide here whether to take it.'], ['out', 'Sent by you', 'You have not referred anyone', 'Pass on work you cannot take. The customer’s name and contact details always stay with you.']] as const).map(([d, title, none, text]) => { const own = rows.filter(r => r.direction === d); return <Panel key={d} title={title} flush>{own.length ? <ul className="divide-y divide-slate-200 border-t border-slate-200">{own.map(item)}</ul> : <EmptyState icon={Share2} title={none}>{text}</EmptyState>}</Panel>; })}</div>}</Loaded>
    {open && <NewReferral to={params.get('new') ?? ''} requestId={params.get('request')} onClose={close} onDone={() => { close(); state.reload(); }} />}</>;
}
function NewReferral({ to, ...rest }: { to: string; requestId: string | null; onClose: () => void; onDone: () => void }) {
  return <Dialog title="Refer work to another business" onClose={rest.onClose}>{to ? <ReferTo to={to} {...rest} /> : <ReferralForm {...rest} />}</Dialog>;
}
function ReferTo({ to, ...rest }: { to: string; requestId: string | null; onClose: () => void; onDone: () => void }) {
  const state = useApi<{ business: BusinessCard }>(useBusiness().path(`/marketplace/businesses/${encodeURIComponent(to)}`));
  return <Loaded state={state} what="the business">{({ business }) => <ReferralForm first={business} {...rest} />}</Loaded>;
}
function ReferralForm({ first, requestId, onClose, onDone }: { first?: BusinessCard; requestId: string | null; onClose: () => void; onDone: () => void }) {
  const { path, owner, info } = useBusiness();
  const { busy, error, run } = useAction();
  const [trade, setTrade] = useState(first?.tradeId ?? Object.keys(TRADE_GUIDE).find(t => t !== info.workspace.trade_id)!);
  const businesses = useApi<Page<BusinessCard>>(path(`/marketplace/businesses?trade=${trade}`));
  const requests = useApi<RequestRow[]>(path('/requests'));
  const [f, setF] = useState({ businessId: first?.id ?? '', summary: '', area: '', requestId: requestId ?? '', agreed: false });
  const choices = [...(first?.tradeId === trade ? [first] : []), ...(businesses.data?.items ?? []).filter(b => !b.mine && b.id !== first?.id)];
  const at = (k: string) => error?.field === k && error.message;
  return <form className="mt-3 space-y-4" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path('/network/referrals'), { businessId: f.businessId, tradeId: trade, summary: f.summary, area: f.area, customerAgreed: f.agreed, requestId: f.requestId || null }); toast(owner ? 'Draft saved. Check it, then send it.' : 'Draft saved for the owner'); onDone(); }); }}>
    <SelectField label="Trade needed" value={trade} onChange={e => { setTrade(e.target.value); setF({ ...f, businessId: '' }); }}><TradeOptions /></SelectField>
    <SelectField label="Send it to" required value={f.businessId} error={at('businessId')} onChange={e => setF({ ...f, businessId: e.target.value })}><option value="">Choose a business</option>{choices.map(b => <option key={b.id} value={b.id}>{b.name}{b.relation === 'connected' ? ' (connected)' : ''}</option>)}</SelectField>
    {(requests.data?.some(r => r.status === 'needs_review')) && <SelectField label="About a waiting request" optional hint="Only for your own records. The other business never sees it." value={f.requestId} onChange={e => setF({ ...f, requestId: e.target.value })}><option value="">None</option>{requests.data.filter(r => r.status === 'needs_review').map(r => <option key={r.id} value={r.id}>{r.details.name}: {r.details.summary.slice(0, 50)}</option>)}</SelectField>}
    <TextArea label="What needs doing" required maxLength={1000} hint="Leave out the customer’s name, phone number and address." error={at('summary')} value={f.summary} onChange={e => setF({ ...f, summary: e.target.value })} /><TextField label="General area" required maxLength={80} error={at('area')} value={f.area} onChange={e => setF({ ...f, area: e.target.value })} />
    <label className="flex items-start gap-3 text-sm"><input type="checkbox" required className="mt-0.5 size-4 accent-emerald-brand" checked={f.agreed} onChange={e => setF({ ...f, agreed: e.target.checked })} /><span>The customer agreed that I pass this work on.</span></label>
    {error && !['businessId', 'summary', 'area'].includes(error.field ?? '') && <FormError error={error} />}<div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={onClose}>Go back</button><button className="button" disabled={busy}>Save draft</button></div></form>;
}

/* Messages */
export function Messages() {
  const { path, owner } = useBusiness();
  const { conversationId } = useParams();
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const state = useApi<ConversationRow[]>(path('/network/conversations'));
  const to = params.get('to');
  const existing = to && state.data?.find(c => c.business.id === to);
  useEffect(() => { if (existing) void navigate(`/app/network/messages/${existing.id}`, { replace: true }); }, [existing, navigate]);
  const open = conversationId ?? to;
  return <><Header /><p className="notice mb-5">Messages stay inside TradeGrid staging. Only connected businesses, or businesses sharing a referral or a job, can write to each other. No email or text message is sent.</p>
    <Loaded state={state} what="messages">{rows => (!rows.length && !to ? <div className="card"><EmptyState icon={MessageSquareText} title="No messages yet" action={<Link className="button-quiet" to="/app/network">See your connections</Link>}>Choose a connected business to start.</EmptyState></div>
      : <div className="card grid grid-cols-1 overflow-hidden md:min-h-[32rem] md:grid-cols-[18rem_1fr]"><ul aria-label="Conversations" className={`divide-y divide-slate-200 border-slate-200 md:border-r ${open ? 'max-md:hidden' : ''}`}>{rows.map(c => <li key={c.id}><Link to={`/app/network/messages/${c.id}`} aria-current={c.id === conversationId || undefined} className={`flex gap-3 px-4 py-3 text-sm focus-visible:-outline-offset-4 ${c.id === conversationId ? 'bg-slate-100 shadow-[inset_3px_0_0_var(--color-emerald-brand)]' : 'hover:bg-slate-50'}`}><LogoMark trade={c.business.tradeId} className="size-10" /><span className="min-w-0 flex-1"><span className="flex items-center justify-between gap-2"><span className={`truncate ${c.unread ? 'font-bold' : 'font-semibold'}`}>{c.business.name}</span>{c.unread > 0 && <span className="rounded-full bg-midnight px-2 text-xs font-semibold text-white">{c.unread}<span className="sr-only"> unread</span></span>}</span><span className="block truncate text-slate-600">{c.last}</span></span></Link></li>)}</ul>
        <div className={`flex min-w-0 flex-col ${open ? '' : 'max-md:hidden'}`}>{conversationId ? <Thread key={conversationId} id={conversationId} changed={state.reload} /> : to && !existing ? owner ? <NewThread to={to} onSent={id => { state.reload(); void navigate(`/app/network/messages/${id}`, { replace: true }); }} /> : <p className="p-5 text-sm">Only the owner can write to other businesses.</p> : <p className="m-auto p-5 text-sm text-slate-600">Choose a conversation.</p>}</div></div>)}</Loaded></>;
}
const Back = () => <Link to="/app/network/messages" aria-label="All messages" className="icon-button md:hidden"><ArrowLeft size={20} aria-hidden /></Link>;
function NewThread({ to, onSent }: { to: string; onSent: (id: string) => void }) {
  const { path } = useBusiness();
  const state = useApi<{ business: BusinessCard }>(path(`/marketplace/businesses/${encodeURIComponent(to)}`));
  return <div className="flex flex-1 flex-col"><Loaded state={state} what="the business">{({ business }) => <><div className="flex min-h-16 items-center gap-3 border-b border-slate-200 px-4"><Back /><h2 className="font-semibold">{business.name}</h2></div><p className="flex-1 p-5 text-sm text-slate-600">This is the start of your conversation.</p><Composer to={to} name={business.name} onSent={onSent} /></>}</Loaded></div>;
}
function Thread({ id, changed }: { id: string; changed: () => void }) {
  const { path, owner, timezone } = useBusiness();
  const state = useApi<Conversation>(path(`/network/conversations/${id}`));
  const read = path(`/network/conversations/${id}/read`);
  const unread = state.data?.row.unread ?? 0;
  useEffect(() => { if (unread) void api(read, {}).then(changed, () => { /* it stays unread and is tried again next time */ }); }, [unread, read, changed]);
  const end = state.data?.messages.length;
  useEffect(() => { const box = document.getElementById('messages'); if (box) box.scrollTop = box.scrollHeight; }, [end]);
  return <Loaded state={state} what="the conversation">{({ row, messages }) => <><div className="flex min-h-16 flex-wrap items-center gap-3 border-b border-slate-200 px-4 py-2"><Back /><h2 className="font-semibold"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/marketplace/businesses/${row.business.id}`}>{row.business.name}</Link></h2><FictionalTag show={row.fictional} /><Link className="ml-auto py-0.5 text-sm underline underline-offset-4" to={`/app/marketplace/businesses/${row.business.id}`}>Profile, report or block</Link></div>
    <ol id="messages" tabIndex={0} aria-label={`Messages with ${row.business.name}`} className="max-h-[28rem] flex-1 space-y-4 overflow-y-auto p-5 text-sm focus-visible:-outline-offset-4">{messages.map(m => <li key={m.id} className={`flex flex-col ${m.mine ? 'items-end' : 'items-start'}`}>{m.about && <p className="mb-1 text-xs text-slate-600">About the {m.about.kind}: {m.about.label}</p>}<p className={`max-w-[85%] rounded-lg px-4 py-2.5 break-words whitespace-pre-line ${m.mine ? 'bg-midnight text-white' : 'bg-slate-200'}`}>{m.body}</p><p className="mt-1 text-xs text-slate-600">{m.mine ? 'You' : row.business.name}, {dayAndTime(m.created_at, timezone)}</p></li>)}</ol>
    {row.open && owner ? <Composer to={row.business.id} name={row.business.name} fictional={!!row.fictional} onSent={() => { state.reload(); changed(); }} /> : <p className="border-t border-slate-200 p-5 text-sm text-slate-600">{row.open ? 'Only the owner can write to other businesses.' : 'You are no longer connected, so nobody can write here. The messages stay for your records.'}</p>}</>}</Loaded>;
}
function Composer({ to, name, fictional, onSent }: { to: string; name: string; fictional?: boolean; onSent: (id: string) => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const [body, setBody] = useState('');
  const [other, setOther] = useState(false);
  return <form className="space-y-3 border-t border-slate-200 p-4" onSubmit={e => { e.preventDefault(); void run(async () => { const r = await api<{ id: string }>(path(`/network/messages${other ? as(to) : ''}`), { businessId: other ? 'me' : to, body }); setBody(''); onSent(r.id); }); }}>
    <div className="flex items-end gap-2"><div className="min-w-0 flex-1"><TextArea label={other ? `Reply as ${name}` : `Message to ${name}`} rows={2} required maxLength={2000} value={body} onChange={e => setBody(e.target.value)} /></div><button className="button" disabled={busy}><Send size={16} aria-hidden />Send</button></div>
    <FormError error={error} />{fictional && <label className="flex items-center gap-3 text-sm"><input type="checkbox" className="size-4 accent-emerald-brand" checked={other} onChange={e => setOther(e.target.checked)} />Write the reply of {name}, who is fictional</label>}</form>;
}
