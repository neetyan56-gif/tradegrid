import { useState, type FormEvent, type ReactNode } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import { Ban, Building2, Flag, Handshake, MessageSquareText, MoreHorizontal, Plus, Share2, Trash2, UserPlus } from 'lucide-react';
import { AVAILABILITY, COLLABORATION, CONTACT_WAYS, REPORT_REASONS, TRADE_GUIDE, WEEKDAYS, type BusinessCard, type BusinessPage, type ContactWay, type OpportunityRow, type OwnProfile, type PublicProfile, type ReportReason } from '@tradegrid/shared';
import { useBusiness } from './business';
import { PictureChoice } from './Marketplace';
import { timeLabel } from './Requests';
import { api, useAction, useApi } from './session';
import { Dialog, EmptyState, FormError, Loaded, Menu, menuItem, Panel, Segments, SelectField, TextArea, TextField, toast } from './ui';
import { Collaborations, COLLABORATION_LABEL, ConnectHeader, FictionalTag, LogoMark, OPEN_LABEL, OpenLabel, PhotoNote, Picture, SaveButton, ServiceRow, TradeOptions, useOpen, tradeName } from './connectParts';
import { WorkFacts } from './Network';

const CONTACT_LABEL: Record<ContactWay, string> = { requests: 'Service requests', messages: 'Messages between connected businesses', both: 'Service requests or messages' };

/** The same view for a visitor, for the owner's own page and for the preview while editing. */
function ProfileView({ profile: p, logo, services, work, actions, fictional }: { profile: PublicProfile; logo: string | null; services: ReactNode; work?: OpportunityRow[]; actions?: ReactNode; fictional?: number }) {
  const cover = p.portfolio.find(x => x.picture)?.picture ?? null;
  const facts: [string, ReactNode][] = [
    ['Business hours', p.hours.some(Boolean) ? <ul>{p.hours.map((h, i) => <li key={i} className="flex justify-between gap-4"><span className="font-normal">{WEEKDAYS[i]}</span><span className="tabular-nums">{h ? `${timeLabel(h.from)} to ${timeLabel(h.to)}` : 'Closed'}</span></li>)}</ul> : 'Not given'],
    ['Service areas', p.areas.join(', ') || 'Not given'], ['Prefers to be contacted by', CONTACT_LABEL[p.contact]], ...(p.collaboration.length ? [['Working with other trades', <Collaborations items={p.collaboration} />] as [string, ReactNode]] : []),
  ];
  return <div><header className="overflow-hidden rounded-xl bg-midnight text-white"><div className="grid md:grid-cols-[1fr_38%]"><div className="flex flex-col gap-5 p-5 sm:p-8"><div className="flex items-start gap-4"><LogoMark logo={logo} trade={p.tradeId} className="size-16" /><div className="min-w-0"><h1 className="text-2xl font-bold break-words sm:text-3xl">{p.name || 'Your business name'}</h1><p className="mt-1 flex flex-wrap items-center gap-x-4 gap-y-1 text-sm text-slate-200">{tradeName(p.tradeId)}<OpenLabel dark value={p.availability} /><FictionalTag show={fictional ?? 0} /></p></div></div>
      <p className="max-w-prose whitespace-pre-line text-slate-100">{p.description || 'No description yet.'}</p>{p.availabilityNote && <p className="text-sm text-slate-200">{p.availabilityNote}</p>}{actions}</div>
      <Picture id={cover} trade={p.tradeId} sizes="(min-width: 768px) 35vw, 100vw" className="h-40 w-full md:h-full md:min-h-64" /></div></header>
    <div className="mt-6 grid items-start gap-6 lg:grid-cols-[1.9fr_1fr]"><div className="min-w-0 space-y-8">
      <section><h2 className="text-lg font-bold">Services</h2>{p.services.length > 0 && <p className="mt-1 text-sm text-slate-700">{p.services.join(', ')}</p>}{services}</section>
      {p.portfolio.length > 0 && <section><h2 className="text-lg font-bold">Projects</h2><ul className="mt-3 grid gap-6 sm:grid-cols-2">{p.portfolio.map((x, i) => <li key={i}>{x.picture && <Picture id={x.picture} trade={p.tradeId} sizes="(min-width: 640px) 30vw, 100vw" className="mb-3 h-44 w-full rounded-md" />}<h3 className="font-semibold">{x.title}</h3>{x.text && <p className="mt-1 text-sm text-slate-700">{x.text}</p>}</li>)}</ul></section>}
      {work && work.length > 0 && <section><h2 className="text-lg font-bold">Looking for other trades</h2><ul className="mt-2 divide-y divide-slate-300 border-y border-slate-300">{work.map(o => <li key={o.id} className="py-4"><h3 className="font-semibold"><Link className="py-0.5 underline-offset-4 hover:underline" to={`/app/network/opportunities#${o.id}`}>{o.title}</Link></h3><WorkFacts o={o} /></li>)}</ul></section>}</div>
      <dl className="card divide-y divide-slate-200 px-5 text-sm">{facts.map(([k, v]) => <div key={k} className="py-4"><dt className="text-slate-600">{k}</dt><dd className="mt-1 font-medium">{v}</dd></div>)}</dl></div></div>;
}

export function BusinessProfile() {
  const { path, owner } = useBusiness();
  const { businessId } = useParams();
  const state = useApi<BusinessPage>(path(`/marketplace/businesses/${businessId}`));
  return <Loaded state={state} what="the business">{d => { const { business: b } = d; return <>
    {b.mine ? <p className="notice mb-5">This is your own page, as others see it.{owner && <> <Link className="link" to="/app/marketplace/profile">Edit my profile</Link></>}</p> : null}
    <ProfileView profile={d.profile} logo={d.logo} fictional={b.fictional} work={d.opportunities} actions={b.mine ? undefined : <Actions b={b} reload={state.reload} />}
      services={d.listings.length ? <ul className="mt-2 divide-y divide-slate-300 border-y border-slate-300">{d.listings.map(l => <li key={l.id}><ServiceRow l={l} /></li>)}</ul> : <p className="mt-2 text-sm text-slate-600">No services are listed right now.</p>} /><PhotoNote /></>; }}</Loaded>;
}
/** Connecting is between owners. Everyone in the office can save a business. */
export function ConnectButton({ b, onDone }: { b: BusinessCard; onDone: () => void }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const dialog = useOpen();
  const [note, setNote] = useState('');
  if (b.mine) return null;
  if (b.relation === 'connected') return <span className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold"><Handshake size={18} aria-hidden className="text-emerald-brand" />Connected</span>;
  if (b.relation === 'received') return <Link className="button" to="/app/network">Answer their request</Link>;
  if (b.relation === 'sent') return <Link className="button-quiet text-midnight" to="/app/network">Connection requested</Link>;
  if (b.relation === 'declined') return null;
  return <><button type="button" className="button-quiet text-midnight" onClick={() => dialog.show(true)}><UserPlus size={16} aria-hidden />Connect</button>{dialog.open && <Dialog title={`Connect with ${b.name}`} onClose={dialog.close}><form className="mt-3 space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path('/network/connections'), { businessId: b.id, note }); toast('Connection request sent'); dialog.close(); onDone(); }); }}>
    <p>Once they accept, you can write to each other.</p><TextArea label="Why you want to connect" optional maxLength={300} value={note} onChange={e => setNote(e.target.value)} /><FormError error={error} /><div className="flex justify-end"><button className="button" disabled={busy}>Send request</button></div></form></Dialog>}</>;
}
function Actions({ b, reload }: { b: BusinessCard; reload: () => void }) {
  const { owner, path } = useBusiness();
  const navigate = useNavigate();
  const { busy, error, run } = useAction();
  const dialog = useOpen<'report' | 'block'>();
  const [reason, setReason] = useState<ReportReason>('spam');
  const [note, setNote] = useState('');
  return <div className="flex flex-wrap items-center gap-2 [&_.button-quiet]:text-midnight">{owner && <ConnectButton b={b} onDone={reload} />}{owner && b.relation === 'connected' && <Link className="button-quiet" to={`/app/network/messages?to=${encodeURIComponent(b.id)}`}><MessageSquareText size={16} aria-hidden />Message</Link>}
    <SaveButton b={b} onDone={reload} /><Link className="button-quiet" to={`/app/network/referrals?new=${encodeURIComponent(b.id)}`}><Share2 size={16} aria-hidden />Refer work</Link>
    {owner && <Menu label={`More for ${b.name}`} trigger={<MoreHorizontal size={20} aria-hidden />} className="icon-button hover:bg-white/10" panel="right-0 w-56 max-sm:right-auto max-sm:left-0"><button type="button" data-close className={menuItem} onClick={() => dialog.show('report')}><Flag size={16} aria-hidden />Report</button><button type="button" data-close className={menuItem} onClick={() => dialog.show('block')}><Ban size={16} aria-hidden />Block</button></Menu>}
    {dialog.open === 'report' && <Dialog title={`Report ${b.name}`} onClose={dialog.close}><form className="mt-3 space-y-4 text-sm" onSubmit={e => { e.preventDefault(); void run(async () => { await api(path('/network/reports'), { businessId: b.id, reason, note }); toast('Report saved'); dialog.close(); }); }}>
      <p>Reports are saved for a later review process. Nobody reads them during the prototype. To stop contact now, block the business.</p><SelectField label="What is wrong" value={reason} onChange={e => setReason(e.target.value as ReportReason)}>{Object.entries(REPORT_REASONS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</SelectField><TextArea label="Details" optional maxLength={1000} value={note} onChange={e => setNote(e.target.value)} /><FormError error={error} /><div className="flex justify-end"><button className="button" disabled={busy}>Save report</button></div></form></Dialog>}
    {dialog.open === 'block' && <Dialog title={`Block ${b.name}?`} onClose={dialog.close}><div className="mt-3 space-y-4 text-sm"><p>You will not see each other, and neither can write, connect or refer work. A connection between you ends. You can unblock them in Network.</p><FormError error={error} /><div className="flex justify-end gap-2"><button type="button" className="button-quiet" onClick={dialog.close}>Go back</button><button type="button" className="button-danger" disabled={busy} onClick={() => void run(async () => { await api(path(`/network/blocks/${b.id}`), { blocked: true }, 'PUT'); toast('Business blocked'); navigate('/app/network'); })}>Block business</button></div></div></Dialog>}</div>;
}

/* Editing */
export function ProfileEditor() {
  const { path, owner } = useBusiness();
  const state = useApi<OwnProfile>(path('/marketplace/profile'));
  return <><ConnectHeader title="Marketplace" intro="One public profile, used by the Marketplace and the Network." links={[['/app/marketplace', 'Find services', true], ['/app/marketplace/requests', 'Requests'], ['/app/marketplace/listings', 'My services'], ['/app/marketplace/profile', 'My profile']]} />
    <Loaded state={state} what="your profile">{own => (owner ? <Editor own={own} /> : own.saved ? <ProfileView profile={own.profile} logo={own.logo} services={null} /> : <div className="card"><EmptyState icon={Building2} title="No public profile yet">Only the owner can write it.</EmptyState></div>)}</Loaded></>;
}
function Editor({ own }: { own: OwnProfile }) {
  const { path } = useBusiness();
  const { busy, error, run } = useAction();
  const [mode, setMode] = useState<'edit' | 'preview'>('edit');
  const [p, setP] = useState(own.profile);
  const [published, setPublished] = useState(own.published === 1);
  const [showLogo, setShowLogo] = useState(own.logo !== null);
  const [lines, setLines] = useState({ services: own.profile.services.join('\n'), areas: own.profile.areas.join('\n') });
  const [saved, setSaved] = useState(own.saved);
  const set = (change: Partial<PublicProfile>) => setP({ ...p, ...change });
  const at = (k: string) => { const f = error?.field?.replace(/^profile\./, ''); return !!f && (f === k || f.startsWith(`${k}.`)) && error!.message; };
  const list = (k: 'services' | 'areas') => ({ value: lines[k], rows: 4, error: at(k), onChange: (e: { target: { value: string } }) => { setLines({ ...lines, [k]: e.target.value }); set({ [k]: e.target.value.split('\n').map(x => x.trim()).filter(Boolean) }); } });
  const save = (e: FormEvent) => { e.preventDefault(); void run(async () => { await api(path('/marketplace/profile'), { profile: p, published, showLogo }, 'PUT'); setSaved(true); toast('Profile saved'); }); };
  return <><div className="mb-5 flex flex-wrap items-center justify-between gap-3"><Segments label="Show" value={mode} options={[['edit', 'Edit'], ['preview', 'Preview']]} onChange={setMode} /><p className="text-sm text-slate-700">{!saved ? 'Not saved yet. Nobody sees it.' : published ? 'Other staging accounts can find this.' : 'Only your own business sees this.'}</p></div>
    {mode === 'preview' ? <ProfileView profile={p} logo={showLogo ? own.logo : null} services={<p className="mt-2 text-sm text-slate-600">Your active services are listed here.</p>} /> : <form className="space-y-5" onSubmit={save}>
      <p className="notice">Write here only what anyone may read. Your jobs, customers, team, photos, prices and private settings are never copied into this page.</p>
      <div className="grid items-start gap-5 xl:grid-cols-2"><Panel title="About the business"><div className="space-y-4"><TextField label="Business name" required maxLength={120} value={p.name} error={at('name')} onChange={e => set({ name: e.target.value })} /><SelectField label="Industry" value={p.tradeId} onChange={e => set({ tradeId: e.target.value, portfolio: p.portfolio.map(x => ({ ...x, picture: null })) })}><TradeOptions /></SelectField>
        <TextArea label="Description" rows={4} maxLength={1000} hint="Do not claim licences or certificates here. TradeGrid cannot check them yet." value={p.description} error={at('description')} onChange={e => set({ description: e.target.value })} />
        <TextArea label="Services offered" hint={`One per line. For example: ${TRADE_GUIDE[p.tradeId]?.services.slice(0, 3).join(', ')}.`} {...list('services')} /><TextArea label="General service areas" hint="One per line. Districts or towns, not addresses." {...list('areas')} /></div></Panel>
        <div className="space-y-5"><Panel title="Availability and contact"><div className="space-y-4"><div className="grid gap-4 sm:grid-cols-2"><SelectField label="Right now" value={p.availability} onChange={e => set({ availability: e.target.value as PublicProfile['availability'] })}>{AVAILABILITY.map(a => <option key={a} value={a}>{OPEN_LABEL[a]}</option>)}</SelectField><TextField label="Note" optional maxLength={120} placeholder="Booking two weeks ahead" value={p.availabilityNote} error={at('availabilityNote')} onChange={e => set({ availabilityNote: e.target.value })} /></div>
          <SelectField label="How you prefer to be contacted" value={p.contact} onChange={e => set({ contact: e.target.value as ContactWay })}>{CONTACT_WAYS.map(w => <option key={w} value={w}>{CONTACT_LABEL[w]}</option>)}</SelectField>
          <fieldset><legend className="label">Working with other trades</legend><div className="mt-2 space-y-2 text-sm">{COLLABORATION.map(c => <label key={c} className="flex min-h-7 items-center gap-3"><input type="checkbox" className="size-4 accent-emerald-brand" checked={p.collaboration.includes(c)} onChange={e => set({ collaboration: e.target.checked ? [...p.collaboration, c] : p.collaboration.filter(x => x !== c) })} />{COLLABORATION_LABEL[c]}</label>)}</div></fieldset></div></Panel>
          <Panel title="Business hours"><ul className="space-y-2 text-sm">{p.hours.map((h, i) => { const put = (next: typeof h) => set({ hours: p.hours.map((x, j) => (j === i ? next : x)) }); const day = WEEKDAYS[i]!; return <li key={day} className="flex min-h-10 flex-wrap items-center gap-3"><label className="flex w-32 items-center gap-3"><input type="checkbox" className="size-4 accent-emerald-brand" checked={!!h} onChange={e => put(e.target.checked ? { from: '08:00', to: '17:00' } : null)} />{day}</label>{h ? <span className="flex items-center gap-2"><input type="time" required aria-label={`${day} from`} className="input w-auto" value={h.from} onChange={e => put({ ...h, from: e.target.value })} />to<input type="time" required aria-label={`${day} to`} className="input w-auto" value={h.to} onChange={e => put({ ...h, to: e.target.value })} /></span> : <span className="text-slate-600">Closed</span>}</li>; })}</ul>{at('hours') && <p role="alert" className="mt-2 text-sm font-medium text-red-800">{at('hours')}</p>}</Panel></div></div>
      <Panel title="Projects" action={p.portfolio.length < 8 && <button type="button" className="link inline-flex items-center gap-1" onClick={() => set({ portfolio: [...p.portfolio, { title: '', text: '', picture: null }] })}><Plus size={16} aria-hidden />Add a project</button>}>{p.portfolio.length ? <ol className="divide-y divide-slate-200">{p.portfolio.map((x, i) => { const put = (c: Partial<typeof x>) => set({ portfolio: p.portfolio.map((y, j) => (j === i ? { ...y, ...c } : y)) }); return <li key={i} className="grid gap-4 py-5 first:pt-0 lg:grid-cols-2"><div className="space-y-4"><TextField label={`Project ${i + 1}`} required maxLength={80} value={x.title} error={at(`portfolio.${i}.title`)} onChange={e => put({ title: e.target.value })} /><TextArea label="What was done" optional maxLength={400} value={x.text} error={at(`portfolio.${i}.text`)} onChange={e => put({ text: e.target.value })} /></div>
        <div className="flex items-start justify-between gap-4"><PictureChoice trade={p.tradeId} value={x.picture} onChange={picture => put({ picture })} /><button type="button" className="icon-button" aria-label={`Remove project ${i + 1}`} onClick={() => set({ portfolio: p.portfolio.filter((_, j) => j !== i) })}><Trash2 size={18} aria-hidden /></button></div></li>; })}</ol> : <p className="text-sm text-slate-600">Describe work you are proud of, without the customer’s name or address.</p>}</Panel>
      <Panel title="Who can see it"><div className="space-y-3 text-sm"><label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 size-4 accent-emerald-brand" checked={published} onChange={e => setPublished(e.target.checked)} /><span><span className="font-semibold">Show this profile to other staging accounts</span><span className="block text-slate-600">It is not on the public internet, and search engines cannot reach it.</span></span></label>
        <label className="flex items-start gap-3"><input type="checkbox" className="mt-0.5 size-4 accent-emerald-brand" disabled={!own.canUseLogo} checked={showLogo} onChange={e => setShowLogo(e.target.checked)} /><span><span className="font-semibold">Show the logo from my invoices</span>{!own.canUseLogo && <span className="block text-slate-600">There is none yet. <Link className="link" to="/app/settings?section=billing">Add a logo</Link></span>}</span></label></div></Panel>
      {error && !['name', 'description', 'services', 'areas', 'hours', 'availabilityNote', 'portfolio'].some(at) && <FormError error={error} />}<button className="button" disabled={busy}>{busy ? 'Saving…' : 'Save profile'}</button></form>}</>;
}
