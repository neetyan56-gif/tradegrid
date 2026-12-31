import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Camera, FolderLock, Hand, MapPinOff, MessageSquareText, PhoneCall, Star, Video } from 'lucide-react';
import { useBusiness } from './business';
import { TRADE_ICONS } from './trades';
import { PageHeader, Panel, PreviewTag } from './ui';
import { useCatalog } from './useCatalog';

/** For modules that are planned but not built. Everything on these pages is to read: no control pretends to work. */
function Preview({ title, does, children }: { title: string; does: string; children: ReactNode }) {
  return <><PageHeader title={<span className="flex flex-wrap items-center gap-3">{title}<PreviewTag /></span>} intro={does} /><p className="notice mb-5"><strong>Not available yet.</strong> This page shows what is planned. Nothing here is live, and the names and messages are fictional.</p>{children}</>;
}
const Points = ({ items }: { items: [typeof Camera, string, string][] }) => <ul className="grid gap-5 md:grid-cols-3">{items.map(([Icon, title, text]) => <li key={title} className="flex gap-3 text-sm"><Icon size={20} aria-hidden className="mt-0.5 shrink-0 text-emerald-brand" /><div><p className="font-semibold">{title}</p><p className="mt-1 text-slate-600">{text}</p></div></li>)}</ul>;
const Rows = ({ items }: { items: [string, string, string?][] }) => <ul className="divide-y divide-slate-100">{items.map(([title, text, end]) => <li key={title} className="flex items-start justify-between gap-4 px-5 py-3 text-sm"><div className="min-w-0"><p className="font-semibold">{title}</p><p className="mt-0.5 text-slate-600">{text}</p></div>{end && <p className="shrink-0 text-slate-600">{end}</p>}</li>)}</ul>;

export function Photos() {
  return <Preview title="Company Photos" does="Work photos, taken in TradeGrid and filed by job."><Panel title="How it will work"><Points items={[[Camera, 'Taken in the app', 'Employees open the work camera and choose the job. Only those photos are saved.'], [FolderLock, 'Private to your business', 'Kept apart from personal photos, and visible to the assigned team and managers.'], [MapPinOff, 'No tracking', 'TradeGrid never uploads a camera roll and never follows anyone’s location.']]} /></Panel>
    <p className="mt-5 text-sm">Each job already has a place for its photos. <Link className="link" to="/app/jobs">Open a job</Link> and choose Photos.</p></Preview>;
}
export const InboxPreview = () => <Preview title="Inbox" does="Customer messages in one place, sorted into requests you can act on."><Panel title="Example messages" flush><Rows items={[['Water heater making noise', 'Hello, our heater has been banging since last night…', 'Urgent request'], ['Quote for a second sink', 'Could someone look at adding a sink in the basement?', 'Quote'], ['Thank you', 'Everything works again. Thanks for coming so quickly.', 'No action']]} /></Panel><p className="mt-5 text-sm">Until then, <Link className="link" to="/app/jobs/new">save a request as a job</Link>.</p></Preview>;
export function Marketplace() {
  const { catalog } = useCatalog();
  return <Preview title="Marketplace" does="Where customers will find and book trades, and businesses will find subcontractors.">
    <div className="space-y-5"><Panel title="Trade categories"><ul className="flex flex-wrap gap-x-6 gap-y-3 text-sm">{catalog?.trades.map(t => { const Icon = TRADE_ICONS[t.id]; return <li key={t.id} className="flex items-center gap-2 font-medium">{Icon && <Icon size={18} aria-hidden className="text-emerald-brand" />}{t.name}</li>; })}</ul></Panel>
      <div className="grid items-start gap-5 lg:grid-cols-2"><Panel title="Example service listings" flush><Rows items={[['Example Peak Electrical', 'Panel upgrades and EV chargers, Sampleton', 'From $180'], ['Sample Ridge Roofing', 'Leak repair and inspections, Sampleton', 'From $250'], ['Fictional Green Landscaping', 'Weekly lawn care, Sampleton', 'From $60']]} /></Panel>
        <Panel title="Example subcontracting requests" flush><Rows items={[['Plumber for a bathroom renovation', 'Posted by Placeholder Construction', '3 days'], ['HVAC technician for a duct inspection', 'Posted by Sample Property Care', '1 day']]} /></Panel></div>
      <Panel title="How booking is planned"><ol className="list-decimal space-y-1 pl-5 text-sm"><li>A customer picks a service and a time.</li><li>You accept, and the job appears in your calendar.</li><li>After payment, TradeGrid keeps a 5% commission. No commission is charged today, because there are no bookings or payments.</li></ol></Panel></div></Preview>;
}
export const NetworkPreview = () => <Preview title="Network" does="Meet other trades, share referrals and work together."><div className="grid items-start gap-5 lg:grid-cols-2"><Panel title="Example profiles" flush><Rows items={[['Example Peak Electrical', 'Electrical, 6 people', 'Sampleton'], ['Sample Ridge Roofing', 'Roofing, 12 people', 'Sampleton']]} /></Panel><Panel title="Example communities" flush><Rows items={[['Residential plumbers', 'Tips, suppliers and code changes'], ['New business owners', 'Pricing, hiring and first customers']]} /></Panel><Panel title="Planned" className="lg:col-span-2"><Points items={[[Hand, 'Referrals', 'Pass on work you cannot take, and see what came of it.'], [MessageSquareText, 'Collaboration', 'Plan a shared job with another business.'], [Star, 'Reputation', 'Build a profile from completed work.']]} /></Panel></div></Preview>;

function Entitlement({ id }: { id: string }) {
  const { info: { features, subscription } } = useBusiness();
  const f = features.find(x => x.id === id)!;
  return <p className="mt-5 text-sm">{f.entitled ? <>Included in your {subscription.plan_name} plan, and turned {f.enabled ? 'on' : 'off'} in your preferences. It will use {f.credits_per_unit} credits a minute once it is available. <Link className="link" to="/app/credits">AI credits</Link></> : <>Not included in {subscription.plan_name}. Available from the Essential plan. <Link className="link" to="/app/settings?section=subscription">Compare plans</Link></>}</p>;
}
export const Receptionist = () => <Preview title="AI Receptionist" does="Answers calls and takes down job details when you can’t."><Panel title="Example call"><dl className="space-y-3 text-sm">{[['Receptionist', 'Thanks for calling. What can we help with?'], ['Caller', 'There’s water under my kitchen sink.'], ['Receptionist', 'I’m sorry to hear that. What’s the address, and is the water shut off?']].map(([who, said], i) => <div key={i} className="sm:flex sm:gap-4"><dt className="w-28 shrink-0 font-semibold">{who}</dt><dd>{said}</dd></div>)}</dl><p className="mt-5 flex gap-3 border-t border-slate-100 pt-4 text-sm"><PhoneCall size={18} aria-hidden className="shrink-0 text-emerald-brand" />The result would be a new customer request for you to confirm.</p></Panel><Entitlement id="receptionist" /></Preview>;
export const Vision = () => <Preview title="Live Vision" does="Lets customers show you the problem over live video."><Panel title="How it will work"><Points items={[[Video, 'Customer opens a link', 'No app to install. They choose to share their camera, and can stop at any time.'], [Hand, 'You see the problem', 'Look before you drive, and bring the right parts.'], [FolderLock, 'Notes on the job', 'What you agree on is saved with the job.']]} /></Panel><Entitlement id="vision" /></Preview>;

export function Help() {
  const { manager, owner } = useBusiness();
  const answers: [string, ReactNode][] = [
    ...(manager ? [['How do I schedule a job?', <>Choose <Link className="link" to="/app/jobs/new">New job</Link>, pick or add a customer, then set a date and time. It appears on the calendar straight away.</>] as [string, ReactNode], ['How do I reschedule or cancel?', 'Open the job. Choose Edit to change the date, or set the status to Cancelled.'] as [string, ReactNode]] : []),
    ['Who can see money?', 'Only the owner sees prices, costs, invoices and revenue. Managers and employees never receive them.'],
    ['What do Preview labels mean?', 'The page describes something planned. It does not work yet.'],
    ...(owner ? [['How do I show TradeGrid to someone?', <>On staging, <Link className="link" to="/app/settings?section=sample">sample data</Link> fills your business with fictional records you can remove later.</>] as [string, ReactNode]] : []),
  ];
  return <><PageHeader title="Help and Support" /><div className="max-w-3xl"><Panel title="Common questions" flush><dl className="divide-y divide-slate-100">{answers.map(([q, a]) => <div key={q} className="px-5 py-4 text-sm"><dt className="font-semibold">{q}</dt><dd className="mt-1 text-slate-700">{a}</dd></div>)}</dl></Panel><p className="mt-5 text-sm text-slate-600">There is no support chat or ticket desk yet. During the prototype, ask the person who gave you access.</p></div></>;
}
export const NotFound = () => <PageHeader title="Page not found" intro={<>Check the address, or go to your <Link className="link" to="/app">dashboard</Link>.</>} />;
