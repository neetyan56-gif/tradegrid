import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BriefcaseBusiness, CalendarDays, FileText, Images, LayoutDashboard, PhoneCall, RotateCcw, Store } from 'lucide-react';
import { DemoTag } from '../ui';
import { BOOKING, CALL, JOBS, LEAK, type DemoJob } from './demoData';
import { PageMeta, wrap } from './parts';
import { Bubble, CalendarScreen, DashboardScreen, GalleryScreen, InvoiceScreen, JobScreen, MarketplaceScreen } from './screens';

const SCREENS = [['dashboard', 'Dashboard', LayoutDashboard], ['job', 'Job details', BriefcaseBusiness], ['calendar', 'Calendar', CalendarDays], ['photos', 'Company photos', Images], ['invoice', 'Invoice preview', FileText], ['request', 'AI request', PhoneCall], ['marketplace', 'Marketplace', Store]] as const;
type ScreenId = (typeof SCREENS)[number][0];
const HINT: Record<ScreenId, string> = {
  dashboard: 'Choose a job in today’s schedule to open it.', job: 'Start or finish the job and see the calendar and dashboard change.', calendar: 'Choose a visit to open the job.', photos: 'Filter by stage. Stock photos and drawings stand in for real job photos.',
  invoice: 'Built from the hours and materials of the open job.', request: 'Step through a scripted call, then turn it into a job.', marketplace: 'Ask for a visit as a customer, then answer as the business.',
};
function RequestScreen({ made, onCreate }: { made: boolean; onCreate: () => void }) {
  const [heard, setHeard] = useState(made ? CALL.length : 1);
  const over = heard === CALL.length;
  return <div className="@container text-sm"><div className="grid gap-4 p-4 @2xl:grid-cols-2 @2xl:p-5"><section className="card"><div className="flex items-center justify-between px-4 py-3"><h2 className="text-lg font-bold">Incoming call</h2><DemoTag /></div><ol aria-live="polite" className="space-y-2.5 border-t border-slate-100 bg-slate-50 p-4">{CALL.slice(0, heard).map(([who, text]) => <Bubble key={text} who={who}>{text}</Bubble>)}</ol>{!over && <div className="p-4"><button type="button" className="button" onClick={() => setHeard(heard + 1)}>Next line</button></div>}</section>
    <section className="card self-start p-4" aria-live="polite"><h2 className="text-lg font-bold">The request it writes</h2>{over ? <><dl className="mt-3 grid grid-cols-[5rem_1fr] gap-y-2"><dt className="text-slate-600">Work</dt><dd className="font-semibold">{LEAK.title}</dd><dt className="text-slate-600">Urgency</dt><dd className="font-semibold">Urgent</dd><dt className="text-slate-600">Customer</dt><dd>{LEAK.customer}</dd><dt className="text-slate-600">Address</dt><dd>{LEAK.address}</dd><dt className="text-slate-600">When</dt><dd>Any time today</dd></dl><p className="mt-4">Nothing is booked yet. You decide.</p><div className="mt-3"><button type="button" className="button" onClick={onCreate}>{made ? 'See it on the calendar' : 'Review and create job'}</button></div></> : <p className="mt-2 text-slate-600">It appears here when the call ends.</p>}</section></div></div>;
}
/** Everything a visitor changes lives in this component's memory. Reloading the page starts over. */
export default function Demo() {
  const [params, setParams] = useSearchParams();
  const screen = SCREENS.find(([id]) => id === params.get('screen'))?.[0] ?? 'dashboard';
  const [jobs, setJobs] = useState(JOBS);
  const [openId, setOpenId] = useState('faucet');
  const [round, setRound] = useState(0);
  const go = (to: ScreenId) => setParams({ screen: to });
  const open = (id: string) => { setOpenId(id); go('job'); };
  const job = jobs.find(j => j.id === openId)!;
  const made = jobs.some(j => j.id === LEAK.id);
  const booked = jobs.some(j => j.id === BOOKING.id);
  const views: Record<ScreenId, ReactNode> = {
    dashboard: <DashboardScreen jobs={jobs} onOpen={open} />, job: <JobScreen job={job} onStatus={(status: DemoJob['status']) => setJobs(jobs.map(j => (j.id === job.id ? { ...j, status } : j)))} onInvoice={() => go('invoice')} />,
    calendar: <CalendarScreen jobs={jobs} onOpen={open} />, photos: <GalleryScreen pick />, invoice: <InvoiceScreen job={job} />, 
    marketplace: <MarketplaceScreen key={round} made={booked} onCreate={() => { if (!booked) setJobs([...jobs, BOOKING]); go('calendar'); }} />,
    request: <RequestScreen key={round} made={made} onCreate={() => { if (!made) setJobs([...jobs, LEAK]); go('calendar'); }} />,
  };
  return <><PageMeta title="Demo" description="Explore TradeGrid with a fictional plumbing company. No login, and nothing is saved." />
    <section className="blueprint on-dark"><div className={`${wrap} py-10 lg:py-14`}><div className="flex flex-wrap items-end justify-between gap-6"><div><h1 className="display text-4xl sm:text-5xl">A day at Summit Plumbing</h1><p className="mt-3 max-w-2xl text-slate-200">Summit Plumbing is made up, and so is everyone in it. Nothing you do here is saved or sent.</p></div><button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline underline-offset-4" onClick={() => { setJobs(JOBS); setOpenId('faucet'); setRound(round + 1); go('dashboard'); }}><RotateCcw size={17} aria-hidden />Start over</button></div>
      <div className="mt-8 overflow-hidden rounded-md bg-[#F5F7FA] text-midnight shadow-2xl ring-1 shadow-black/40 ring-black/20 lg:grid lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Demo screens" className="bg-[#0b1622] text-white max-lg:border-b max-lg:border-white/15 lg:p-3"><ul className="grid grid-cols-2 gap-1 p-2 sm:grid-cols-4 lg:grid-cols-1 lg:p-0">{SCREENS.map(([id, name, Icon]) => <li key={id}><Link to={`?screen=${id}`} aria-current={screen === id ? 'page' : undefined} className="flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm text-slate-200 hover:bg-white/10 aria-[current=page]:bg-white/15 aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_3px_0_0_#059669]"><Icon size={18} aria-hidden className="shrink-0" />{name}</Link></li>)}</ul></nav>
        <div className="min-w-0 lg:min-h-[44rem]"><p className="border-b border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:px-5">{HINT[screen]}</p><div key={screen} className="swap light">{views[screen]}</div></div></div>
      <p className="mt-6 text-sm text-slate-200">These screens use TradeGrid’s own parts with fictional data. The app behind the login has more: teams, pay, reports and settings.</p></div></section></>;
}
