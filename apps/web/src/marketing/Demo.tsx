import { useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BriefcaseBusiness, CalendarDays, Camera, FileText, HardHat, Images, LayoutDashboard, Network, PhoneCall, RotateCcw, ScanEye, Store } from 'lucide-react';
import { Scene } from '../scenes';
import { DemoTag } from '../ui';
import { BOOKING, CALL, JOBS, LEAK, REFERRAL, type DemoJob } from './demoData';
import { CameraDemo, NetworkDemo, OnboardingScreen, PillarsScreen, PlansScreen, VisionScreen, WelcomeScreen, WorkerScreen } from './demoScreens';
import { PageMeta, StageTag, wrap, type Stage } from './parts';
import { Bubble, CalendarScreen, DashboardScreen, GALLERY, GalleryScreen, InvoiceScreen, JobScreen, MarketplaceScreen, type Shot } from './screens';

const SCREENS = [['dashboard', 'Dashboard', LayoutDashboard], ['job', 'Job details', BriefcaseBusiness], ['calendar', 'Calendar', CalendarDays], ['camera', 'Camera', Camera], ['photos', 'Company photos', Images], ['worker', 'Employee app', HardHat], ['invoice', 'Invoice preview', FileText], ['request', 'AI request', PhoneCall], ['vision', 'Live Vision', ScanEye], ['marketplace', 'Marketplace', Store], ['network', 'Network', Network]] as const;
type ScreenId = (typeof SCREENS)[number][0] | 'welcome' | 'pillars' | 'onboarding' | 'plans';
const HINT: Record<ScreenId, string> = {
  dashboard: 'Choose a job in today’s schedule to open it.', job: 'Start or finish the job and see the calendar and dashboard change.', calendar: 'Choose a visit to open the job.', photos: 'Filter by stage. Stock photos and drawings stand in for real job photos.',
  invoice: 'Built from the hours and materials of the open job.', request: 'Step through a scripted call, then turn it into a job.', marketplace: 'Ask for a visit as a customer, then answer as the business.',
  camera: 'Choose the job and the stage, then take a photo.', worker: 'Finish a job as the employee, then look at the dashboard.', vision: 'Start looking, and see what it marks.', network: 'Answer a referral from another trade.',
  welcome: 'What a visitor reads first.', pillars: 'How the product is organized.', onboarding: 'Choose a trade and see what changes.', plans: 'The same prices as the pricing page.',
};
/** Each stop says what is real. `later` names what is missing, so nobody has to ask. */
const TOUR: [screen: ScreenId, title: string, stage: Stage, text: string, later?: string][] = [
  ['welcome', 'The website', 'works', 'This is where a trade business meets TradeGrid. No customer numbers or reviews are claimed, because there are none yet.'],
  ['pillars', 'Manage, connect and grow', 'works', 'Managing the business works today. Connecting and growing can be tried with fictional businesses.', 'Opening the Marketplace and the Network to the public.'],
  ['onboarding', 'Set up for your trade', 'works', 'A new business picks its trade, and its services, AI features and credit split follow from that.'],
  ['dashboard', 'The owner’s morning', 'works', 'Money received, costs, open jobs and today’s visits on one page. Only the owner sees the money.'],
  ['job', 'One job, everything on it', 'works', 'Status, visit, notes, hours and materials. Finish it here and the dashboard counts it.'],
  ['camera', 'TradeGrid Camera', 'works', 'Each photo is filed under its job. In the app it uses the phone’s camera and keeps working without signal.', 'Shared cloud storage. Until then photos stay on the phone that took them.'],
  ['worker', 'The employee’s app', 'works', 'An employee sees only their own jobs, without prices.', 'An app in the phone stores. Today it runs in the phone’s browser.'],
  ['invoice', 'From job to invoice', 'works', 'Hours and materials become lines, and tax is added. Finish a job first to preview its own invoice.', 'Sending by email and taking card payments. Today you print or save a PDF, and record payments yourself.'],
  ['request', 'AI Receptionist', 'simulated', 'A scripted caller, and the request it would leave. A person always decides before anything is booked.', 'A phone line and a voice.'],
  ['vision', 'Live Vision', 'simulated', 'Prepared observations on a drawing. It never calls anything safe and never gives a diagnosis.', 'Live video and an AI model that looks at it.'],
  ['marketplace', 'Marketplace', 'simulated', 'Play both sides of a booking and see the 5% commission worked out. No money moves.', 'Real customers, payments and public listings.'],
  ['network', 'Network', 'simulated', 'A heating company passes on a plumbing job. Only the trade, the area and a short summary travel. The customer’s name stays with them.', 'Real businesses, once there is a way to check who they are.'],
  ['plans', 'Pricing', 'works', 'Five plans, from free to custom. Every plan includes the basic tools.', 'Billing. Nothing can be bought yet.'],
];
function RequestScreen({ made, onCreate }: { made: boolean; onCreate: () => void }) {
  const [heard, setHeard] = useState(made ? CALL.length : 1);
  const over = heard === CALL.length;
  return <div className="@container text-sm"><div className="grid gap-4 p-4 @2xl:grid-cols-2 @2xl:p-5"><section className="card"><div className="flex items-center justify-between px-4 py-3"><h2 className="text-lg font-bold">Incoming call</h2><DemoTag /></div><ol aria-live="polite" className="space-y-2.5 border-t border-slate-100 bg-slate-50 p-4">{CALL.slice(0, heard).map(([who, text]) => <Bubble key={text} who={who}>{text}</Bubble>)}</ol>{!over && <div className="p-4"><button type="button" className="button" onClick={() => setHeard(heard + 1)}>Next line</button></div>}</section>
    <section className="card self-start p-4" aria-live="polite"><h2 className="text-lg font-bold">The request it writes</h2>{over ? <><dl className="mt-3 grid grid-cols-[5rem_1fr] gap-y-2"><dt className="text-slate-600">Work</dt><dd className="font-semibold">{LEAK.title}</dd><dt className="text-slate-600">Urgency</dt><dd className="font-semibold">Urgent</dd><dt className="text-slate-600">Customer</dt><dd>{LEAK.customer}</dd><dt className="text-slate-600">Address</dt><dd>{LEAK.address}</dd><dt className="text-slate-600">When</dt><dd>Any time today</dd></dl><p className="mt-4">Nothing is booked yet. You decide.</p><div className="mt-3"><button type="button" className="button" onClick={onCreate}>{made ? 'See it on the calendar' : 'Review and create job'}</button></div></> : <p className="mt-2 text-slate-600">It appears here when the call ends.</p>}</section></div></div>;
}
/** Everything a visitor changes lives in this component's memory. Reloading the page starts over. */
export default function Demo() {
  const [params, setParams] = useSearchParams();
  const at = Number(params.get('stop'));
  const stop = TOUR[at - 1];
  const asked = params.get('screen');
  const screen = asked && asked in HINT ? asked as ScreenId : stop?.[0] ?? 'dashboard';
  const [jobs, setJobs] = useState(JOBS);
  const [openId, setOpenId] = useState('faucet');
  const [taken, setTaken] = useState<Shot[]>([]);
  const [round, setRound] = useState(0);
  /** A tour stays open while a visitor looks around. */
  const address = (to: ScreenId) => ({ ...(stop ? { stop: String(at) } : {}), screen: to });
  const go = (to: ScreenId) => setParams(address(to));
  const open = (id: string) => { setOpenId(id); go('job'); };
  const job = jobs.find(j => j.id === openId)!;
  const has = (j: DemoJob) => jobs.some(x => x.id === j.id);
  const book = (j: DemoJob) => { if (!has(j)) setJobs([...jobs, j]); go('calendar'); };
  const setStatus = (id: string, status: DemoJob['status']) => setJobs(jobs.map(j => (j.id === id ? { ...j, status } : j)));
  const views: Record<ScreenId, ReactNode> = {
    dashboard: <DashboardScreen jobs={jobs} onOpen={open} />, job: <JobScreen job={job} onStatus={status => setStatus(job.id, status)} onInvoice={() => go('invoice')} />,
    calendar: <CalendarScreen jobs={jobs} onOpen={open} />, photos: <GalleryScreen pick of={[...taken, ...GALLERY]} />, invoice: <InvoiceScreen job={job} />,
    camera: <CameraDemo jobs={jobs} taken={taken.length} onTake={(j, stage) => setTaken([{ stage, job: j.title, art: <Scene id="sink" /> }, ...taken])} onSee={() => go('photos')} />,
    worker: <WorkerScreen jobs={jobs} onStatus={(j, status) => { setStatus(j.id, status); setOpenId(j.id); }} onPhoto={() => go('camera')} />,
    marketplace: <MarketplaceScreen key={round} made={has(BOOKING)} onCreate={() => book(BOOKING)} />,
    request: <RequestScreen key={round} made={has(LEAK)} onCreate={() => book(LEAK)} />,
    network: <NetworkDemo key={round} made={has(REFERRAL)} onCreate={() => book(REFERRAL)} />,
    vision: <VisionScreen />, welcome: <WelcomeScreen />, pillars: <PillarsScreen />, onboarding: <OnboardingScreen />, plans: <PlansScreen />,
  };
  const step = 'inline-flex min-h-11 items-center rounded-sm px-4 font-semibold';
  return <><PageMeta title="Demo" description="Explore TradeGrid with a fictional plumbing company. No login, and nothing is saved." />
    <section className="blueprint on-dark"><div className={`${wrap} py-10 lg:py-14`}><div className="flex flex-wrap items-end justify-between gap-6"><div><h1 className="display text-4xl sm:text-5xl">A day at Summit Plumbing</h1><p className="mt-3 max-w-2xl text-pretty text-slate-200">Summit Plumbing is made up, and so is everyone in it. Nothing you do here is saved or sent.</p></div><div className="flex flex-wrap items-center gap-x-6 gap-y-2">{!stop && <Link className="btn" to="?stop=1">Take the guided tour</Link>}<button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline underline-offset-4" onClick={() => { setJobs(JOBS); setOpenId('faucet'); setTaken([]); setRound(round + 1); setParams(stop ? { stop: '1' } : { screen: 'dashboard' }); }}><RotateCcw size={17} aria-hidden />Start over</button></div></div>
      {stop && <section aria-label="Guided tour" className="mt-8 rounded-md bg-white p-5 text-midnight sm:p-6"><div aria-live="polite"><div className="flex flex-wrap items-center gap-x-4 gap-y-2"><h2 className="text-2xl font-bold">{stop[1]}</h2><StageTag stage={stop[2]} /><p className="text-sm text-slate-600 sm:ml-auto">Stop {at} of {TOUR.length}</p></div><p className="mt-2 max-w-3xl text-pretty">{stop[3]}</p>{stop[4] && <p className="mt-2 flex max-w-3xl flex-wrap items-baseline gap-x-2.5 gap-y-1 text-sm text-slate-700"><StageTag stage="planned" /><span className="min-w-0 flex-1 basis-60">{stop[4]}</span></p>}</div>
        <div aria-hidden className="mt-4 h-1 bg-slate-200"><div className="h-full bg-emerald-brand" style={{ width: `${at / TOUR.length * 100}%` }} /></div>
        <div className="mt-4 flex flex-wrap items-center gap-2">{at > 1 && <Link className={`${step} ring-1 ring-slate-300 ring-inset hover:bg-slate-100`} to={`?stop=${at - 1}`}>Back</Link>}{at < TOUR.length ? <Link className={`${step} bg-midnight text-white hover:bg-slate-700`} to={`?stop=${at + 1}`}>Next<span className="max-sm:sr-only">: {TOUR[at]![1]}</span></Link> : <Link className={`${step} bg-midnight text-white hover:bg-slate-700`} to="?screen=dashboard">Explore on your own</Link>}{screen !== stop[0] && <Link className="link ml-2" to={`?stop=${at}`}>Return to this stop</Link>}{at < TOUR.length && <Link className={`${step} text-slate-700 underline underline-offset-4 ml-auto`} to={`?screen=${screen}`}>End tour</Link>}</div></section>}
      <div className={`${stop ? 'mt-4' : 'mt-8'} overflow-hidden rounded-md bg-[#F5F7FA] text-midnight shadow-2xl ring-1 shadow-black/40 ring-black/20 lg:grid lg:grid-cols-[14rem_1fr]`}>
        <nav aria-label="Demo screens" className="bg-[#0b1622] text-white max-lg:border-b max-lg:border-white/15 lg:p-3"><ul className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:p-0">{SCREENS.map(([id, name, Icon]) => <li key={id} className="shrink-0"><Link to={`?${new URLSearchParams(address(id))}`} aria-current={screen === id ? 'page' : undefined} className="flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm whitespace-nowrap text-slate-200 hover:bg-white/10 aria-[current=page]:bg-white/15 aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_3px_0_0_#059669]"><Icon size={18} aria-hidden className="shrink-0" />{name}</Link></li>)}</ul></nav>
        <div className="min-w-0 lg:min-h-[36rem]"><p className="border-b border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:px-5">{HINT[screen]}</p><div key={screen} className="swap light">{views[screen]}</div></div></div>
      <p className="mt-6 text-sm text-slate-200">These screens use TradeGrid’s own parts with fictional data. The app behind the login has more: teams, pay, reports and settings.</p></div></section></>;
}
