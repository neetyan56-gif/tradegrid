import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { Bookmark, BookmarkCheck, Camera, MapPin } from 'lucide-react';
import { COLLABORATION, TRADE_GUIDE, type BookingStatus, type BusinessCard, type Collaboration, type ListingCard, type ListingStatus, type OpenForWork, type ReferralStatus } from '@tradegrid/shared';
import { useBusiness } from './business';
import { money, plural } from './format';
import { Photo } from './marketing/parts';
import { PHOTOS, type PhotoId } from './marketing/photos';
import { api, useAction } from './session';
import { TRADE_ICONS } from './trades';
import { DemoTag, FormError, PageHeader, toast } from './ui';

/* What Marketplace and Network share. */

/** Title, what is real about it, and the pages inside this part of TradeGrid. */
export function ConnectHeader({ title, intro, links, children }: { title: string; intro: string; links: [to: string, label: string, end?: boolean][]; children?: ReactNode }) {
  const nav = useRef<HTMLElement>(null);
  const { pathname } = useLocation();
  useEffect(() => { const row = nav.current!; const on = row.querySelector<HTMLElement>('[aria-current]'); if (on) row.scrollLeft = on.offsetLeft - row.offsetLeft - 40; }, [pathname]); // on a phone the row is wider than the screen
  return <><PageHeader title={<span className="flex flex-wrap items-center gap-3">{title}<DemoTag /></span>} intro={intro}>{children}</PageHeader>
    <nav ref={nav} aria-label={title} className="mb-5 flex gap-6 overflow-x-auto border-b border-slate-300">{links.map(([to, label, end]) => <NavLink key={to} to={to} end={end} className={({ isActive }) => `-mb-px flex min-h-11 items-center border-b-[3px] text-sm font-semibold whitespace-nowrap ${isActive ? 'border-emerald-brand text-midnight' : 'border-transparent text-slate-600 hover:text-midnight'}`}>{label}</NavLink>)}</nav></>;
}
export const tradeName = (id: string) => TRADE_GUIDE[id]?.name ?? '';
export const TradeOptions = () => <>{Object.entries(TRADE_GUIDE).map(([id, t]) => <option key={id} value={id}>{t.name}</option>)}</>;

export const OPEN_LABEL: Record<OpenForWork, string> = { open: 'Taking new work', limited: 'Limited openings', full: 'Fully booked' };
const OPEN_DOT: Record<OpenForWork, string> = { open: 'bg-emerald-brand', limited: 'bg-amber-500', full: 'bg-slate-400' };
export const OpenLabel = ({ value, dark }: { value: OpenForWork; dark?: boolean }) => <span className={`inline-flex items-center gap-1.5 text-sm ${dark ? 'text-white' : 'text-slate-700'}`}><span aria-hidden className={`size-2 rounded-full ${OPEN_DOT[value]}`} />{OPEN_LABEL[value]}</span>;
export const COLLABORATION_LABEL: Record<Collaboration, string> = { subcontract: 'Takes subcontract work', hire: 'Hires subcontractors', referrals: 'Exchanges referrals', large_projects: 'Joins larger projects', equipment: 'Shares equipment' };
export const Collaborations = ({ items }: { items: Collaboration[] }) => <>{COLLABORATION.filter(c => items.includes(c)).map(c => COLLABORATION_LABEL[c]).join(', ')}</>;
export const FictionalTag = ({ show }: { show: number | boolean }) => (show ? <span className="tag border border-dashed border-slate-400 bg-white text-slate-600">Fictional</span> : null);

const STATE: Record<BookingStatus | ListingStatus | ReferralStatus | 'open' | 'filled' | 'closed' | 'chosen', [string, string]> = {
  requested: ['Waiting for an answer', 'bg-amber-100 text-amber-900'], accepted: ['Accepted', 'bg-emerald-brand/15 text-midnight'], declined: ['Declined', 'bg-slate-200 text-slate-800'], withdrawn: ['Withdrawn', 'bg-slate-200 text-slate-800'],
  draft: ['Draft', 'bg-slate-200 text-slate-800'], active: ['Active', 'bg-emerald-brand/15 text-midnight'], inactive: ['Inactive', 'bg-amber-100 text-amber-900'], archived: ['Archived', 'text-slate-600 ring-1 ring-slate-300 ring-inset'],
  sent: ['Waiting for an answer', 'bg-amber-100 text-amber-900'], open: ['Open', 'bg-emerald-brand/15 text-midnight'], filled: ['Filled', 'bg-blue-100 text-blue-900'], closed: ['Closed', 'bg-slate-200 text-slate-800'], chosen: ['Chosen', 'bg-emerald-brand/15 text-midnight'],
};
export const StateTag = ({ state }: { state: keyof typeof STATE }) => <span className={`tag ${STATE[state][1]}`}>{STATE[state][0]}</span>;

/** A credited photograph of the trade, or the trade's sign where no picture was chosen. Decorative: the text beside it says everything. */
export function Picture({ id, trade, className, sizes }: { id: string | null; trade: string; className: string; sizes: string }) {
  const Icon = TRADE_ICONS[trade] ?? Camera;
  return id && id in PHOTOS ? <Photo id={id as PhotoId} alt="" sizes={sizes} className={className} /> : <span aria-hidden className={`grid place-items-center bg-midnight text-white ${className}`}><Icon size={28} /></span>;
}
export const LogoMark = ({ logo, trade, className = 'size-12' }: { logo?: string | null; trade: string; className?: string }) => {
  const Icon = TRADE_ICONS[trade] ?? Camera;
  return logo ? <img src={`data:image/jpeg;base64,${logo}`} alt="" className={`shrink-0 rounded-md bg-white object-contain ring-1 ring-slate-300 ${className}`} /> : <span aria-hidden className={`grid shrink-0 place-items-center rounded-md bg-midnight text-white ring-1 ring-white/25 ${className}`}><Icon size={22} /></span>;
};
export const PhotoNote = () => <p className="mt-5 text-xs text-slate-600">Photographs show the trade, not the work of these businesses. <Link className="underline underline-offset-4" to="/photo-credits">Photo credits</Link></p>;

export const priceText = (l: Pick<ListingCard, 'pricing' | 'price_cents' | 'currency'>) => (l.pricing === 'quote' || l.price_cents === null ? 'Quote on request' : `${l.pricing === 'from' ? 'From ' : ''}${money(l.price_cents, l.currency)}`);
/** One service as a customer sees it: the picture, what it is, who does it, what it costs. */
export function ServiceRow({ l, preview }: { l: ListingCard; preview?: boolean }) {
  const title = <span className="font-semibold break-words">{l.title}</span>;
  return <article className="@container relative"><div className="flex gap-4 py-4 @xl:gap-5"><Picture id={l.picture} trade={l.trade_id} sizes="11rem" className="h-20 w-24 shrink-0 rounded-md @xl:h-28 @xl:w-44" />
    <div className="flex min-w-0 flex-1 flex-col gap-x-6 gap-y-1 @xl:flex-row @xl:justify-between"><div className="min-w-0"><h3 className="text-base">{preview ? title : <Link className="underline-offset-4 after:absolute after:inset-0 hover:underline" to={`/app/marketplace/services/${l.id}`}>{title}</Link>}</h3>
      <p className="flex flex-wrap items-center gap-2 text-sm text-slate-700">{l.business_name}<FictionalTag show={l.fictional} />{l.mine ? <span className="tag bg-slate-200 text-slate-800">Yours</span> : null}</p>
      <p className="mt-1.5 line-clamp-2 max-w-prose text-sm text-slate-600 @max-xl:hidden">{l.description}</p></div>
      <div className="shrink-0 text-sm @xl:w-40 @xl:text-right"><p className="text-base font-bold">{priceText(l)}</p>{l.area && <p className="text-slate-600">{l.area}</p>}{l.business_availability !== 'open' && <p className="mt-1"><OpenLabel value={l.business_availability} /></p>}</div></div></div></article>;
}
export function SaveButton({ b, onDone }: { b: Pick<BusinessCard, 'id' | 'name' | 'saved'>; onDone: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const Icon = b.saved ? BookmarkCheck : Bookmark;
  return <><button type="button" aria-pressed={!!b.saved} aria-label={`${b.saved ? 'Saved' : 'Save'}: ${b.name}`} className="button-quiet relative" disabled={busy} onClick={() => void run(async () => { await api(path(`/marketplace/businesses/${b.id}/saved`), { saved: !b.saved }, 'PUT'); toast(b.saved ? 'Removed from saved' : 'Business saved'); onDone(); })}><Icon size={16} aria-hidden className={b.saved ? 'text-emerald-brand' : ''} />{b.saved ? 'Saved' : 'Save'}</button><FormError error={error} /></>;
}
/** One business. `end` is what can be done with it on this page. */
export function BusinessRow({ b, note, end }: { b: BusinessCard; note?: ReactNode; end?: ReactNode }) {
  return <article aria-label={b.name} className="flex flex-col gap-4 py-5 sm:flex-row sm:items-start sm:justify-between"><div className="flex min-w-0 gap-4"><LogoMark trade={b.tradeId} />
    <div className="min-w-0"><h3 className="flex flex-wrap items-center gap-2 text-base font-semibold"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/marketplace/businesses/${b.id}`}>{b.name}</Link><FictionalTag show={b.fictional} />{b.mine ? <span className="tag bg-slate-200 text-slate-800">Yours</span> : null}</h3>
      <p className="flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-700"><span>{tradeName(b.tradeId)}</span><OpenLabel value={b.availability} />{b.listings > 0 && <span>{plural(b.listings, 'service')} listed</span>}</p>
      {note && <p className="mt-1.5 text-sm font-medium">{note}</p>}{b.description && <p className="mt-1.5 max-w-prose text-sm text-slate-600">{b.description}</p>}
      {b.areas.length > 0 && <p className="mt-1.5 flex items-start gap-1.5 text-sm text-slate-600"><MapPin size={16} aria-hidden className="mt-0.5 shrink-0" />{b.areas.join(', ')}</p>}</div></div>
    {end && <div className="flex shrink-0 flex-wrap gap-2 max-sm:pl-16">{end}</div>}</article>;
}

/** Lets one person show both sides of a conversation. Only offered for fictional businesses, and the API refuses it for any other. */
export const OtherSide = ({ name, children }: { name: string; children: ReactNode }) => <div className="mt-3 rounded-md border border-dashed border-slate-400 bg-slate-50 p-3 text-sm"><p className="text-slate-700">{name} is fictional and has no login. To show both sides, answer for them:</p><div className="mt-2 flex flex-wrap gap-2">{children}</div></div>;
/** A button that does one thing, says so, and shows its own refusal. */
export function Act({ to, body = {}, method, done, children, className = 'button-quiet', onDone }: { to: string; body?: unknown; method?: string; done: string; children: ReactNode; className?: string; onDone: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  return <><button type="button" className={className} disabled={busy} onClick={() => void run(async () => { await api(path(to), body, method); toast(done); onDone(); })}>{children}</button>{error && <p role="alert" className="w-full text-sm font-medium text-red-800">{error.message}</p>}</>;
}
export const as = (businessId: string) => `?as=${encodeURIComponent(businessId)}`;
/** Opens and closes one form on a page. */
export function useOpen<T = true>() { const [open, setOpen] = useState<T | null>(null); return { open, show: setOpen, close: () => setOpen(null) }; }
