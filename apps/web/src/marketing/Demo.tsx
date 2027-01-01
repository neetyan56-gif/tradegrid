import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, useSearchParams } from 'react-router-dom';
import { BriefcaseBusiness, CalendarDays, Camera, CircleHelp, FileText, Grid2X2, HardHat, Images, LayoutDashboard, Maximize, Minimize, Network, NotebookText, PackageSearch, PhoneCall, RotateCcw, ScanEye, Store, X } from 'lucide-react';
import { Dialog } from '../ui';
import { useCatalog } from '../useCatalog';
import { CallStory, CameraStory, CloseScreen, CommissionScreen, DashboardStory, InvoiceStory, JobStory, MaterialFinder, MarketStory, NetworkStory, OnboardingScreen, PlansScreen, ProblemScreen, RequestStory, shotsOf, StatusList, VisionScreen, WorkerScreen } from './demoScreens';
import { MODES, safeMode, safeStop, STOPS, stopsOf, type Mode, type StopId } from './demoStops';
import { caughtUp, START, weekOf, type Story } from './demoStory';
import { PageMeta, StageTag, wrap } from './parts';
import { CalendarScreen, GALLERY, GalleryScreen, JobScreen } from './screens';

const SCREENS = [['dashboard', 'Dashboard', LayoutDashboard], ['receptionist', 'AI request', PhoneCall], ['calendar', 'Calendar', CalendarDays], ['job', 'Job details', BriefcaseBusiness], ['materials', 'Material Finder', PackageSearch], ['camera', 'Camera', Camera], ['photos', 'Company photos', Images], ['worker', 'Employee app', HardHat], ['vision', 'Live Vision', ScanEye], ['invoice', 'Invoice preview', FileText], ['marketplace', 'Marketplace', Store], ['network', 'Network', Network]] as const;
type ScreenId = StopId | 'photos';
const HINT: Partial<Record<ScreenId, string>> = {
  dashboard: 'Choose a visit to open the job.', receptionist: 'Step through a scripted call, then turn it into a job.', calendar: 'Choose a visit to open the job.', job: 'Start or finish the job and see the calendar and dashboard change.', materials: 'Describe parts in your own words. All suppliers and prices are made up.',
  camera: 'Choose a category, then take a photo.', photos: 'Filter by stage. Stock photos and drawings stand in for real job photos.', worker: 'Finish a job as the employee, then look at the dashboard.', vision: 'Ask the customer first, then see what it marks.', invoice: 'Built from the recorded hours and materials.', marketplace: 'Ask for a visit as a customer, then answer as the business.', network: 'Send an offer, or answer a referral.',
};
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, '0')}`;

/** Everything a visitor changes lives in this component's memory. Reloading keeps the stop in the address and starts its buttons over. */
export default function Demo() {
  const [params, setParams] = useSearchParams();
  const presenting = params.has('stop');
  const [story, setStory] = useState(START);
  const [openId, setOpenId] = useState('faucet');
  const [changed, setChanged] = useState<Record<string, Story['status']>>({});
  const [round, setRound] = useState(0);
  const catalog = useCatalog(presenting); // asked for at the first stop, so the prices are ready long before theirs
  const restart = () => { setStory(START); setOpenId('faucet'); setChanged({}); setRound(round + 1); };

  const mode = safeMode(params.get('mode'));
  const stops = stopsOf(mode);
  const at = safeStop(params.get('stop'), stops.length);
  const asked = params.get('screen') === 'request' ? 'receptionist' : params.get('screen'); // the old name, still linked from the website
  const screen: ScreenId = presenting ? stops[at - 1]!.id : asked && asked in HINT ? asked as ScreenId : 'dashboard';
  const order = STOPS.map(s => s.id as string);
  const s = caughtUp(story, m => (presenting ? order.indexOf(screen) > order.indexOf(m) : m === 'request' && screen === 'materials'));
  const set = (patch: Partial<Story>) => setStory({ ...s, ...patch });
  const go = (to: ScreenId) => setParams({ screen: to });
  const jobs = weekOf(s).map(j => (changed[j.id] ? { ...j, status: changed[j.id]! } : j));
  const open = (id: string) => { setOpenId(id); go('job'); };
  const mark = (id: string, status: Story['status']) => (id === 'story' ? set({ status }) : setChanged({ ...changed, [id]: status }));
  const job = jobs.find(j => j.id === openId) ?? jobs[0]!;
  const play = { s, set };
  const free = <T,>(action: T) => (presenting ? undefined : action); // while presenting, no button leads away from the stop
  const [status, setStatus] = useState(false);
  const view = (): ReactNode => { switch (screen) {
    case 'problem': return <ProblemScreen />;
    case 'onboarding': return <OnboardingScreen />;
    case 'dashboard': return <DashboardStory s={s} jobs={jobs} onOpen={free(open)} />;
    case 'receptionist': return presenting ? <CallStory {...play} /> : <><CallStory {...play} />{s.heard > 8 && <RequestStory {...play} />}</>;
    case 'request': return <RequestStory {...play} />;
    case 'calendar': return <div className="mx-auto max-w-6xl"><CalendarScreen jobs={jobs} onOpen={free(open)} /></div>;
    case 'job': return presenting || job.id === 'story' ? <JobStory {...play} onMaterials={free(() => go('materials'))} onInvoice={free(() => go('invoice'))} /> : <JobScreen job={job} onStatus={st => mark(job.id, st)} />;
    case 'materials': return <MaterialFinder {...play} />;
    case 'camera': return <CameraStory {...play} onSee={free(() => go('photos'))} />;
    case 'photos': return <GalleryScreen pick of={[...shotsOf(s), ...GALLERY.map(g => (g.job === 'Kitchen faucet replacement' ? { ...g, job: 'Kitchen drain repair' } : g))]} />;
    case 'worker': return <WorkerScreen jobs={jobs} onStatus={(j, st) => { mark(j.id, st); setOpenId(j.id); }} />;
    case 'vision': return <VisionScreen {...play} />;
    case 'invoice': return <InvoiceStory {...play} />;
    case 'marketplace': return <MarketStory {...play} />;
    case 'commission': return <CommissionScreen />;
    case 'network': return <NetworkStory {...play} />;
    case 'plans': return <PlansScreen {...catalog} />;
    case 'close': return <CloseScreen onStatus={() => setStatus(true)} onRestart={() => { restart(); setParams(to(1)); }} />;
  } };
  const notes = params.get('notes') === '1';
  const to = (stop: number, m: Mode = mode, n = notes) => ({ ...(m === 'founder' ? {} : { mode: m }), stop: String(stop), ...(n ? { notes: '1' } : {}) });
  const meta = <PageMeta title="Demo" description="Explore TradeGrid with a fictional plumbing company. No login, and nothing is saved." />;
  const what = status && <Dialog title="What is real today?" onClose={() => setStatus(false)}><StatusList /></Dialog>;
  if (presenting) return <>{meta}<Presenter key="presenter" {...{ mode, at, notes, to }} onRestart={() => { restart(); setParams(to(1)); }} onStatus={() => setStatus(true)}><div key={`${screen}-${round}`} className="stage-view">{view()}</div></Presenter>{what}</>;

  return <>{meta}<section className="blueprint on-dark"><div className={`${wrap} py-10 lg:py-14`}><div className="flex flex-wrap items-end justify-between gap-6"><div><h1 className="display text-4xl sm:text-5xl">A day at Summit Plumbing</h1><p className="mt-3 max-w-2xl text-pretty text-slate-200">Summit Plumbing is made up, and so is everyone in it. Nothing you do here is saved or sent.</p></div>
        <button type="button" className="inline-flex min-h-11 cursor-pointer items-center gap-2 font-semibold underline underline-offset-4" onClick={() => { restart(); go('dashboard'); }}><RotateCcw size={17} aria-hidden />Start over</button></div>
      <nav aria-label="Guided demos" className="mt-8 grid gap-px overflow-hidden rounded-md bg-white/25 md:grid-cols-3">{(Object.keys(MODES) as Mode[]).map(m => <Link key={m} to={`?${new URLSearchParams(to(1, m, false))}`} className="bg-midnight px-5 py-4 hover:bg-[#1b2c3e]"><span className="block text-lg font-bold underline decoration-emerald-brand decoration-2 underline-offset-4">{MODES[m][0]}</span><span className="text-slate-200">{stopsOf(m).length} stops, {MODES[m][1]}{m === 'founder' && '. Start here'}</span></Link>)}</nav>
      <div className="mt-4 overflow-hidden rounded-md bg-[#F5F7FA] text-midnight shadow-2xl ring-1 shadow-black/40 ring-black/20 lg:grid lg:grid-cols-[14rem_1fr]">
        <nav aria-label="Demo screens" className="bg-[#0b1622] text-white max-lg:border-b max-lg:border-white/15 lg:p-3"><ul className="flex gap-1 overflow-x-auto p-2 lg:flex-col lg:p-0">{SCREENS.map(([id, name, Icon]) => <li key={id} className="shrink-0"><Link to={`?screen=${id}`} aria-current={screen === id ? 'page' : undefined} className="flex min-h-11 items-center gap-2.5 rounded-sm px-3 text-sm whitespace-nowrap text-slate-200 hover:bg-white/10 aria-[current=page]:bg-white/15 aria-[current=page]:font-semibold aria-[current=page]:text-white aria-[current=page]:shadow-[inset_3px_0_0_#059669]"><Icon size={18} aria-hidden className="shrink-0" />{name}</Link></li>)}</ul></nav>
        <div className="min-w-0 lg:min-h-[36rem]"><p className="border-b border-slate-200 bg-white px-4 py-3 text-sm text-slate-700 sm:px-5">{HINT[screen]}</p><div key={`${screen}-${round}`} className="swap light text-sm">{view()}</div></div></div>
      <p className="mt-6 text-sm text-slate-200">These screens use fictional data. The app behind the login has more: teams, pay, reports and settings. <button type="button" className="cursor-pointer py-1 font-semibold underline underline-offset-4" onClick={() => setStatus(true)}>What is real today?</button></p></div></section>{what}</>;
}

/** Keys that belong to what is focused, such as a text field or a slider, are left alone. */
const busy = (e: KeyboardEvent) => e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey || !!document.querySelector('dialog[open]') || (e.target as HTMLElement).closest?.('input, textarea, select, [contenteditable], [role=tablist]') !== null;
function Presenter({ mode, at, notes, to, onRestart, onStatus, children }: { mode: Mode; at: number; notes: boolean; to: (stop: number, mode?: Mode, notes?: boolean) => Record<string, string>; onRestart: () => void; onStatus: () => void; children: ReactNode }) {
  const [, setParams] = useSearchParams();
  const [list, setList] = useState(false);
  const [wide, setWide] = useState(!!document.fullscreenElement);
  const area = useRef<HTMLDivElement>(null);
  const stops = stopsOf(mode);
  const stop = stops[at - 1]!;
  const href = (n: number, m?: Mode, withNotes?: boolean) => `?${new URLSearchParams(to(n, m, withNotes))}`;
  const go = (n: number) => { if (n >= 1 && n <= stops.length && n !== at) setParams(to(n)); };
  useEffect(() => {
    const key = (e: KeyboardEvent) => { if (busy(e)) return; const n = { ArrowRight: at + 1, ArrowLeft: at - 1, Home: 1 }[e.key]; if (n !== undefined) { e.preventDefault(); go(n); } };
    window.addEventListener('keydown', key);
    return () => window.removeEventListener('keydown', key);
  });
  useEffect(() => { const change = () => setWide(!!document.fullscreenElement); document.addEventListener('fullscreenchange', change); return () => document.removeEventListener('fullscreenchange', change); }, []);
  useEffect(() => { area.current!.scrollTop = 0; }, [stop.id]);
  const top = 'inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm font-semibold hover:bg-white/15 aria-pressed:bg-white aria-pressed:text-midnight';
  const label = 'max-xl:sr-only';
  const end = stops.slice(0, at).reduce((sum, x) => sum + x.time[mode], 0);
  const bottom = 'inline-flex min-h-12 items-center justify-center rounded-md px-5 font-semibold';
  return <div className="stage on-dark flex min-h-0 flex-1 flex-col">
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 bg-midnight px-4 py-2 text-white"><Grid2X2 size={22} aria-hidden className="shrink-0 text-emerald-brand" /><div className="flex min-w-0 flex-1 basis-56 flex-wrap items-center gap-x-3 gap-y-1" aria-live="polite"><h1 className="text-xl leading-tight font-bold">{stop.title}</h1>{stop.stage && <StageTag stage={stop.stage} />}{stop.optional && <span className="tag bg-white/15">Optional</span>}</div>
      <div role="group" aria-label="Presentation" className="flex items-center"><button type="button" className={top} aria-pressed={notes} onClick={() => setParams(to(at, mode, !notes), { replace: true })}><NotebookText size={18} aria-hidden /><span className={label}>Notes</span></button><button type="button" className={top} onClick={onStatus}><CircleHelp size={18} aria-hidden /><span className={label}>What is real?</span></button>
        {document.fullscreenEnabled && <button type="button" className={top} onClick={() => { void (wide ? document.exitFullscreen() : document.documentElement.requestFullscreen()).catch(() => {}); }}>{wide ? <Minimize size={18} aria-hidden /> : <Maximize size={18} aria-hidden />}<span className={label}>{wide ? 'Leave full screen' : 'Full screen'}</span></button>}
        <button type="button" className={top} onClick={onRestart}><RotateCcw size={18} aria-hidden /><span className={label}>Start over</span></button><Link className={top} to="/demo"><X size={18} aria-hidden /><span className={label}>Exit</span></Link></div></div>
    <div className="flex min-h-0 flex-1 max-lg:flex-col"><div ref={area} role="region" aria-label={stop.title} tabIndex={0} className="light relative min-h-0 min-w-0 flex-1 overflow-y-auto bg-[#F5F7FA]"><div className="border-b border-slate-200 bg-white py-2.5"><div className="mx-auto max-w-6xl px-4 md:px-5"><h2 className="text-lg leading-snug font-semibold text-pretty">{stop.point}</h2><p className="text-sm text-slate-700">{stop.real}</p></div></div>{children}</div>
      {notes && <aside aria-label="Presenter notes" className="light max-h-[40%] overflow-y-auto border-t-4 border-emerald-brand bg-white p-4 text-midnight lg:max-h-none lg:w-80 lg:border-t-0 lg:border-l-4"><h2 className="font-bold">Practice notes</h2><p className="text-sm text-slate-700">Everyone who sees this screen sees them. Close them before you present.</p>
        <h3 className="mt-4 font-semibold">Say</h3><p className="text-lg leading-relaxed">{mode === 'quick' ? stop.quick ?? stop.say : stop.say}</p><h3 className="mt-4 font-semibold">Click</h3><p>{stop.click}</p><h3 className="mt-4 font-semibold">They should remember</h3><p>{stop.point}</p><h3 className="mt-4 font-semibold">Be honest about</h3><p>{stop.real}</p><p className="mt-4 border-t border-slate-200 pt-3 tabular-nums">About {stop.time[mode]} seconds. Be done by {clock(end)}.</p></aside>}</div>
    <div className="bg-midnight px-4 pb-[max(.5rem,env(safe-area-inset-bottom))] text-white"><div role="progressbar" aria-label="Progress" aria-valuemin={1} aria-valuemax={stops.length} aria-valuenow={at} className="-mx-4 h-1 bg-white/20"><div className="h-full bg-emerald-brand" style={{ width: `${at / stops.length * 100}%` }} /></div>
      <nav aria-label="Stops" className="flex items-center justify-between gap-2 pt-2"><button type="button" disabled={at === 1} className={`${bottom} cursor-pointer border border-slate-500 hover:bg-white/15 disabled:cursor-not-allowed disabled:opacity-50`} onClick={() => go(at - 1)}>Back</button>
        <button type="button" aria-haspopup="dialog" className="min-h-12 cursor-pointer rounded-md px-3 font-semibold underline underline-offset-4 hover:bg-white/15" onClick={() => setList(true)}>{at} of {stops.length}<span className="sr-only">, choose a stop</span></button>
        <button type="button" disabled={at === stops.length} className={`${bottom} cursor-pointer bg-white text-midnight hover:bg-slate-200 disabled:cursor-not-allowed disabled:opacity-50`} onClick={() => go(at + 1)}>{at === stops.length ? 'The end' : <>{stop.optional ? 'Skip or next' : 'Next'}<span className="max-md:sr-only">: {stops[at]!.title}</span></>}</button></nav></div>
    {list && <Dialog title="Go to a stop" side="right" onClose={() => setList(false)}><div className="mt-3 text-base" onClick={e => { if ((e.target as HTMLElement).closest('a')) setList(false); }}><h3 className="font-semibold">Length</h3><ul className="mt-1.5 space-y-1.5">{(Object.keys(MODES) as Mode[]).map(m => <li key={m}><Link aria-current={m === mode ? 'true' : undefined} className="block rounded-md border border-slate-300 px-3 py-2 aria-[current]:border-midnight aria-[current]:bg-midnight aria-[current]:text-white" to={href(Math.max(1, stopsOf(m).findIndex(x => x.id === stop.id) + 1), m)}><span className="font-semibold">{MODES[m][0]}</span>, {MODES[m][1]}</Link></li>)}</ul>
      <h3 className="mt-4 font-semibold">Stops</h3><ol className="mt-1.5">{stops.map((x, i) => <li key={x.id}><Link aria-current={i + 1 === at ? 'step' : undefined} className="flex min-h-10 items-center gap-3 rounded-md px-2 hover:bg-slate-100 aria-[current]:bg-slate-200 aria-[current]:font-semibold" to={href(i + 1)}><span className="w-5 text-right tabular-nums text-slate-600">{i + 1}</span>{x.title}{x.optional && ' (optional)'}</Link></li>)}</ol></div></Dialog>}
  </div>;
}
