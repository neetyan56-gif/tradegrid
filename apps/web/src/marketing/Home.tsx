import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Scene } from '../scenes';
import { NAV } from './nav';
import { Actions, BeforeAfter, Closing, lead, LoginLink, Measure, PageMeta, Phone, Photo, StageKey, StageTag, Tabs, Window, wrap, type Stage } from './parts';
import type { PhotoId } from './photos';
import { CallScreen, CameraScreen, DashboardScreen, GalleryScreen, InboxArt, InvoiceArt, MarketplaceScreen, MyPhone, ReceiptArt, ReportArt, VisionArt } from './screens';

const SHOWCASE = [
  { id: 'manage', name: 'Manage', head: 'Know what today looks like before the first van leaves.', text: 'Jobs, people and money sit in one place, so the office and the crew look at the same plan.', to: '/product/business-management', action: 'See business management', screen: 'dashboard', label: 'The TradeGrid dashboard for Summit Plumbing, with revenue, jobs and today’s schedule',
    items: [['Dashboard', 'works'], ['Jobs', 'works'], ['Customers', 'works'], ['Scheduling', 'works'], ['Employees', 'works'], ['Invoices', 'works']] },
  { id: 'document', name: 'Document', head: 'Every photo ends up on the job it belongs to.', text: 'Take the picture in TradeGrid and it is filed by job, not lost between birthday parties in a camera roll.', to: '/product/camera', action: 'See TradeGrid Camera', screen: 'gallery', label: 'The company photo library, with photos labelled before, progress and after',
    items: [['TradeGrid Camera', 'works'], ['Company Photos', 'works'], ['Job suggestions from your location', 'works'], ['Before and after', 'works'], ['AI walkthrough reports', 'simulated']] },
  { id: 'automate', name: 'Automate', head: 'Paperwork that arrives half done.', text: 'AI prepares the request, the invoice or the receipt. A person checks it and decides. No AI company is connected yet, so these follow a script.', to: '/product/ai', action: 'See AI Intelligence', screen: 'call', label: 'A scripted call with the AI Receptionist, next to a message sorted by the AI Inbox',
    items: [['AI Receptionist', 'simulated'], ['Live Vision', 'simulated'], ['AI Inbox', 'simulated'], ['Invoice automation', 'simulated'], ['Receipt scanning', 'simulated']] },
  { id: 'connect', name: 'Connect', head: 'Work you cannot take is work someone else needs.', text: 'A marketplace for customers and a network for trades. You can try both with fictional businesses. Neither is open to the public.', to: '/product/marketplace', action: 'See the Marketplace', screen: 'market', label: 'The simulated marketplace, with services from four fictional trade businesses',
    items: [['Marketplace', 'simulated'], ['Subcontracting', 'simulated'], ['Professional Network', 'simulated'], ['Referrals', 'simulated']] },
] as const satisfies readonly { id: string; items: readonly (readonly [string, Stage])[]; [key: string]: unknown }[];
const SCREENS: Record<string, ReactNode> = {
  dashboard: <DashboardScreen />, gallery: <GalleryScreen />, market: <MarketplaceScreen />,
  call: <div className="grid bg-slate-100 md:grid-cols-[1fr_1fr]"><CallScreen lines={5} /><div className="hidden border-l border-slate-200 md:block"><p className="bg-slate-200 px-4 py-3.5 text-sm font-semibold">AI Inbox</p><InboxArt /><p className="border-t border-slate-200 bg-slate-200 px-4 py-3.5 text-sm font-semibold">Receipt OCR</p><ReceiptArt /></div></div>,
};
function Showcase() {
  const [tab, setTab] = useState<(typeof SHOWCASE)[number]['id']>('manage');
  const s = SHOWCASE.find(x => x.id === tab)!;
  return <section className="blueprint on-dark" aria-labelledby="showcase"><div className={`${wrap} py-20 lg:py-28`}>
    <h2 id="showcase" className="display max-w-4xl text-5xl sm:text-6xl lg:text-7xl">Your entire business. Connected.</h2>
    <Tabs label="Parts of TradeGrid" tabs={SHOWCASE.map(x => [x.id, x.name] as const)} value={tab} onChange={setTab} className="mt-10 grid grid-cols-2 border-white/25 sm:flex sm:gap-10 sm:border-b lg:mt-14" tabClass={on => `min-h-14 cursor-pointer border-b-4 text-left text-2xl font-bold sm:-mb-px lg:text-3xl ${on ? 'border-emerald-brand text-white' : 'border-white/20 text-slate-300 hover:text-white sm:border-transparent'}`}>
      <div key={tab} className="swap grid gap-10 pt-10 lg:grid-cols-[22rem_1fr] lg:gap-14 lg:pt-14"><div><h3 className="text-2xl leading-tight font-bold text-balance sm:text-3xl">{s.head}</h3><p className="mt-4 text-lg text-slate-200">{s.text}</p>
        <ul className="mt-6 border-t border-white/20">{s.items.map(([name, stage]) => <li key={name} className="flex items-center justify-between gap-3 border-b border-white/20 py-2.5 font-medium">{name}<StageTag stage={stage} /></li>)}</ul>
        <p className="mt-7 flex flex-wrap gap-x-8 gap-y-3"><Link className="link" to={s.to}>{s.action}</Link><Link className="link" to="/demo">Try it in the demo</Link></p></div>
        <Window title="Summit Plumbing" label={s.label} className="max-h-[36rem] self-start lg:max-h-[42rem]">{SCREENS[s.screen]}</Window></div></Tabs>
  </div></section>;
}

const TRADES: [id: string, photo: PhotoId, place: string, line: string][] = [
  ['construction', 'drywall', 'col-span-2 lg:col-span-7 lg:row-span-2', 'Long jobs, many costs, one file.'],
  ['plumbing', 'pumps', 'col-span-2 lg:col-span-5', 'The call, the leak, the invoice.'],
  ['roofing', 'shingles', 'col-span-2 sm:col-span-1 lg:col-span-5', 'Proof of what was under the shingles.'],
  ['electrical', 'switchgear', 'col-span-2 sm:col-span-1 lg:col-span-4', 'See the panel before you book.'],
  ['landscaping', 'pavers', 'col-span-2 sm:col-span-1 lg:col-span-5', 'Crews and sites, day by day.'],
  ['hvac', 'condensers', 'col-span-2 sm:col-span-1 lg:col-span-3', 'Ready for the first cold night.'],
];
const names = Object.fromEntries(NAV[1]!.links.map(l => [l.to, l.label]));
export const TradeWall = () => <ul className="grid auto-rows-[15rem] grid-cols-2 gap-1.5 sm:auto-rows-[18rem] lg:auto-rows-[20rem] lg:grid-cols-12">{TRADES.map(([id, photo, place, line]) => <li key={id} className={`zoom relative overflow-hidden bg-midnight ${place}`}><Link to={`/industries/${id}`} className="group absolute inset-0 -outline-offset-4!"><Photo id={photo} sizes={id === 'construction' ? '(min-width: 1024px) 58vw, 100vw' : '(min-width: 1024px) 42vw, 100vw'} className="size-full" alt="" /><span className="absolute bottom-0 left-0 bg-midnight px-5 pt-3 pb-4 text-white transition-[padding] group-hover:pr-10"><span className="display block text-3xl">{names[`/industries/${id}`]}</span><span className="mt-1.5 block text-sm">{line}</span></span></Link></li>)}</ul>;

const Work = ({ name, children, art, label }: { name: string; children: ReactNode; art: ReactNode; label: string }) => <li><h3 className="display text-3xl sm:text-4xl">{name}</h3><p className="mt-3 max-w-md text-slate-700">{children}</p><div role="img" aria-label={label} className="mt-6 overflow-hidden rounded-sm shadow-lg ring-1 ring-slate-300"><div inert>{art}</div></div></li>;

export default function Home() {
  return <><PageMeta title="Built for the people who build everything" description="TradeGrid helps skilled trades manage jobs, document work and prepare paperwork in one connected platform. Explore a demo with fictional data." />
    <section className="blueprint on-dark relative overflow-hidden"><div className="relative lg:min-h-[54rem]">
      <div className="hero-photo relative h-[46vw] min-h-60 overflow-hidden lg:absolute lg:top-0 lg:right-0 lg:h-[33rem] lg:w-[54%]"><Photo id="framing" eager sizes="(min-width: 1024px) 50vw, 100vw" className="size-full object-[50%_70%]" /></div>
      <div className={`${wrap} relative pt-10 pb-6 lg:pt-20 xl:pt-24`}><div className="lg:w-[56%]"><h1 className="display text-[clamp(3rem,13.5vw,5rem)] lg:text-[clamp(4.5rem,6.9vw,6.5rem)] lg:[text-shadow:0_0_40px_#101E2D]">Built for the people who build everything.</h1></div>
        <div className="mt-7 max-w-md lg:w-[36%]"><p className="text-lg leading-relaxed text-slate-100">Manage your jobs, document your work, automate customer communication and discover new business opportunities — all from one connected platform.</p><div className="mt-8"><Actions><LoginLink className="btn-secondary" /></Actions></div><p className="mt-5 text-sm text-slate-300">Early stage. Accounts are by invitation, and every demo screen says what is simulated.</p></div></div>
      <div className="hero-screen relative mx-5 mt-8 flex items-end justify-center gap-4 pb-12 sm:mx-8 lg:absolute lg:right-10 lg:bottom-0 lg:mx-0 lg:mt-0 lg:pb-0 xl:right-16">
        <Window title="Summit Plumbing" label="TradeGrid on a computer: this month’s money and today’s jobs for a fictional plumbing company" className="hidden h-[23rem] w-[38rem] rounded-b-none! sm:block lg:hidden xl:block xl:w-[34rem] min-[1500px]:w-[42rem]"><DashboardScreen /></Window>
        <Phone label="TradeGrid on a phone: a plumber’s jobs for today" className="h-[29rem] sm:-ml-28 lg:h-[27rem] lg:rounded-b-none! lg:border-b-0"><MyPhone /></Phone></div>
    </div></section>

    <section className="bg-white" aria-labelledby="trades"><div className={`${wrap} grid items-end gap-6 pt-20 pb-10 lg:grid-cols-[1fr_24rem] lg:pt-28 lg:pb-14`}><h2 id="trades" className="display text-5xl sm:text-6xl lg:text-7xl">Six trades. None of them work at a desk.</h2><p className={lead}>A plumber’s emergency is not a roofer’s inspection. Pick your trade to see how TradeGrid fits it.</p></div><TradeWall /></section>

    <Showcase />

    <section className="overflow-hidden bg-white" aria-labelledby="camera"><div className={`${wrap} grid gap-14 py-20 lg:grid-cols-[1fr_20rem_1fr] lg:gap-12 lg:py-28`}>
      <div><h2 id="camera" className="display text-5xl xl:text-6xl">Your work photos belong at work.</h2><p className={`${lead} mt-6`}>Open the camera on a job site. TradeGrid suggests the job you are standing in, and you confirm it.</p><p className="mt-4 text-slate-700">It looks at your location only when you ask, and never opens your personal camera roll.</p><p className="mt-7"><Link className="link" to="/product/camera">How the camera works</Link></p>
        <div className="mt-10 border-l-4 border-emerald-brand pl-5"><h3 className="font-bold">Where photos are kept</h3><dl className="mt-3 space-y-3"><div><dt><StageTag stage="works" /></dt><dd className="mt-1 text-slate-700">On this test site, photos stay on the phone that took them, and wait in an upload queue.</dd></div><div><dt><StageTag stage="planned" /></dt><dd className="mt-1 text-slate-700">Shared cloud storage. The upload code exists, but no storage is switched on here, so no backup is promised.</dd></div></dl></div></div>
      <div className="relative mx-auto"><div aria-hidden className="hatch absolute -inset-x-8 top-16 h-72 opacity-50" /><Phone label="The TradeGrid Camera suggesting the job “Water heater inspection” for a photo of copper pipes" className="relative"><CameraScreen /></Phone></div>
      <div className="space-y-10"><BeforeAfter what="The pipe under a kitchen sink" before={<Scene id="sink" />} after={<Scene id="sinkRepaired" />} /><div><h3 className="flex flex-wrap items-center gap-2.5 text-xl font-bold">From what you say to a report<StageTag stage="simulated" /></h3><div role="img" aria-label="A spoken note turned into a list of completed work" className="mt-4 overflow-hidden rounded-sm shadow-lg ring-1 ring-slate-300"><div inert><ReportArt /></div></div></div></div>
    </div></section>

    <section className="bg-[#E4E7EC]" aria-labelledby="ai"><div className={`${wrap} py-20 lg:py-28`}><div className="grid gap-8 lg:grid-cols-[1fr_22rem] lg:items-end"><h2 id="ai" className="display text-5xl sm:text-6xl lg:text-7xl">AI for the parts you do at the kitchen table.</h2><div><StageKey /><p className="mt-4 text-sm">Everything in this section is <strong>simulated</strong>.</p></div></div>
      <div className="mt-14 grid gap-8 bg-midnight text-white lg:grid-cols-[1fr_24rem]"><div className="flex flex-col justify-end gap-5 p-7 sm:p-12"><h3 className="display text-4xl sm:text-5xl">A call while your hands are full</h3><p className="max-w-lg text-lg text-slate-200">The AI Receptionist greets the caller, writes down the problem and puts a request in your queue. Nothing is booked until you say so. If the caller describes danger, fixed rules tell them to get away and call for help.</p><p className="on-dark"><Link className="link" to="/product/ai#receptionist">See how a call is handled</Link></p></div><div role="img" aria-label="A scripted call about water coming through a ceiling" className="bg-slate-100 text-midnight sm:mt-10 sm:mr-10"><div inert><CallScreen lines={4} /></div></div></div>
      <ul className="mt-16 gap-x-20 space-y-16 lg:columns-2 [&>li]:break-inside-avoid">
        <Work name="Live Vision" label="A drawing of a breaker panel with two numbered observations" art={<VisionArt scene="panel" notes={[[.62, .5, 'One breaker looks darker than the others'], [.25, .6, 'The panel door is open']]} />}>Look at the problem with the customer before you drive out. It points at what it sees. It never says whether something is safe.</Work>
        <Work name="AI Inbox" label="A customer message sorted into work, urgency and timing" art={<InboxArt />}>Turns a long message into the three things you need: what work, how urgent, and when.</Work>
        <Work name="AI Invoice Builder" label="Invoice lines suggested from a job’s hours and materials" art={<InvoiceArt />}>Collects hours and materials already on the job. Missing something? It tells you instead of guessing.</Work>
        <Work name="Receipt OCR" label="A supply receipt beside the supplier, total and job read from it" art={<ReceiptArt />}>Reads the supplier, the total and the items, then asks which job they belong to. You check before it counts.</Work>
        <Work name="AI Job Documentation" label="A spoken note turned into a list of completed work" art={<ReportArt />}>Walk through the finished job and talk. The report is a draft until you approve it.</Work>
      </ul></div></section>

    <section className="bg-white" aria-labelledby="pillars"><div className={`${wrap} py-20 lg:py-28`}><h2 id="pillars" className="sr-only">Manage, connect and grow</h2>
      <Measure className="mb-6 text-slate-600">From the first call to the next opportunity</Measure>
      {([['Manage', 'Run your business.', 'Jobs, customers, the calendar, your team, invoices and costs.', '/product/business-management', 'See business management', 'works', ''], ['Connect', 'Build professional relationships.', 'A network where trades know each other’s work and share jobs that are too big for one.', '/product/network', 'See the Network', 'simulated', 'lg:pl-[14%]'], ['Grow', 'Discover new opportunities.', 'A marketplace where customers find you, and other businesses hire you.', '/product/marketplace', 'See the Marketplace', 'simulated', 'lg:pl-[28%]']] as const).map(([word, head, text, to, action, stage, step]) => <div key={word} className={`grid items-end gap-x-12 gap-y-3 border-b border-slate-300 py-8 lg:grid-cols-[auto_1fr] ${step}`}><h3 className="display text-[clamp(4.25rem,12vw,10rem)] leading-[.85]!">{word}</h3><div className="max-w-md lg:pb-3"><p className="flex flex-wrap items-center gap-2.5 text-xl font-bold">{head}<StageTag stage={stage} /></p><p className="mt-2 text-slate-700">{text}</p><p className="mt-3"><Link className="link" to={to}>{action}</Link></p></div></div>)}
    </div></section>
    <Closing /></>;
}
