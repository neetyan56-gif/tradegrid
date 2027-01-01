import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Actions, Closing, Faq, LoginLink, PageMeta, Photo, StageKey, wrap } from './parts';
import { PHOTOS, type PhotoId } from './photos';

const Top = ({ title, children }: { title: string; children?: ReactNode }) => <section className="blueprint on-dark"><div className={`${wrap} py-16 lg:py-24`}><h1 className="display max-w-5xl text-5xl sm:text-6xl lg:text-7xl">{title}</h1>{children && <div className="mt-6 max-w-2xl text-lg text-slate-100 sm:text-xl">{children}</div>}</div></section>;
const Row = ({ title, children }: { title: string; children: ReactNode }) => <section className="border-b border-slate-300"><div className={`${wrap} grid gap-6 py-12 lg:grid-cols-[22rem_1fr] lg:py-16`}><h2 className="display text-3xl sm:text-4xl">{title}</h2><div className="max-w-3xl space-y-4 text-lg text-slate-700">{children}</div></div></section>;

const GUIDES: [string, string, string[]][] = [
  ['Set up your business', 'For owners, the first time', ['Open your invitation and log in.', 'Choose your trade or trades. This sets how AI credits are split.', 'Pick a plan. Every plan is a demonstration, and nothing is charged.', 'Add your logo, hourly rate and tax in Settings, under Invoices.']],
  ['Book a job', 'For owners and managers', ['Choose New job.', 'Pick a customer, or add one on the spot.', 'Describe the work and set a priority.', 'Give it a date, a time and the people who go.', 'Check the calendar. The job is there straight away.']],
  ['Document a job', 'For everyone on site', ['Open the camera from your phone’s bottom bar.', 'Choose the job, or ask for a suggestion from your location.', 'Take the photo and say what it shows: before, progress, after or an issue.', 'Later, open the job to compare before and after.']],
  ['Invoice a job', 'For owners', ['Open the finished job and choose Create invoice.', 'Check the hours, materials and tax.', 'Save it as a PDF and send it to your customer yourself.', 'Mark it as sent, and write down the payment when it arrives.']],
  ['Add your team', 'For owners', ['Open Team and choose to invite someone.', 'Give them a role: manager or employee.', 'Copy the invitation link and send it to them.', 'They log in with that link and see only what their role allows.']],
  ['Try the AI safely', 'For owners', ['Open AI Receptionist and check your hours and greeting.', 'Run a demonstration call.', 'Read the request it wrote, and turn it into a job.', 'Remove the sample data when you are done.']],
];
export const Guides = () => <><PageMeta title="Product guides" description="Short guides for common TradeGrid tasks: set up, book, document and invoice a job." /><Top title="Six things people do first">Each guide describes TradeGrid as it works today.</Top>
  <div className="bg-white">{GUIDES.map(([title, who, steps]) => <section key={title} className="border-b border-slate-300"><div className={`${wrap} grid gap-6 py-12 lg:grid-cols-[22rem_1fr] lg:py-16`}><div><h2 className="display text-3xl sm:text-4xl">{title}</h2><p className="mt-3 text-slate-600">{who}</p></div><ol className="grid content-start gap-x-8 sm:grid-cols-2">{steps.map((s, i) => <li key={s} className="flex gap-4 border-t border-slate-300 py-4"><span className="display w-6 text-2xl">{i + 1}</span>{s}</li>)}</ol></div></section>)}</div><Closing /></>;

export const FaqPage = () => <><PageMeta title="Frequently asked questions" description="Honest answers about what TradeGrid does today, what is simulated and what is planned." /><Top title="Questions we expect you to ask" />
  <div className="bg-white">{([['TradeGrid today', [
    ['Can I sign up?', 'Not by yourself. TradeGrid is at an early stage and accounts are by invitation. You can use the demo without an account.'],
    ['What do “simulated” and “planned” mean?', <StageKey key="k" />],
    ['Which trades is it for?', 'Plumbing, electrical, HVAC, roofing, construction and landscaping. You can choose more than one.'],
    ['Is there an app in the app store?', 'No. TradeGrid runs in the browser on a phone, tablet or computer.'],
    ['Does it work without a connection?', 'The camera keeps photos on the phone until there is a connection. Everything else needs one.']]],
  ['People and privacy', [
    ['Can my workers see prices?', 'No. Prices, costs, pay and revenue are sent only to the owner.'],
    ['Does TradeGrid track where people are?', 'No. Your phone’s location is used only when you tap to ask for a job suggestion. It stays on your phone and is not saved.'],
    ['Does it look through my personal photos?', 'No. It uses only pictures you take in TradeGrid or choose yourself.'],
    ['Is my customers’ data sent to an AI company?', 'No. None is connected.']]],
  ['Money', [
    ['What does it cost?', <>Nothing today. The planned prices are on the <Link className="link" to="/pricing">pricing page</Link>.</>],
    ['Can customers pay me through TradeGrid?', 'No. You send the invoice and get paid outside TradeGrid, then write the payment down.'],
    ['Does TradeGrid email my invoices?', 'Not yet. You save a PDF and send it yourself.']]]] as [string, [string, ReactNode][]][]).map(([title, items]) => <section key={title}><div className={`${wrap} grid gap-8 py-14 lg:grid-cols-[22rem_1fr] lg:py-20`}><h2 className="display text-4xl sm:text-5xl">{title}</h2><Faq items={items} /></div></section>)}</div><Closing /></>;

export const HelpPage = () => <><PageMeta title="Help centre" description="Help with logging in to TradeGrid, using the demo, and who to ask." /><Top title="Help centre">There is no support desk yet. Most login trouble has one of these causes.</Top><div className="bg-white">
  <Row title="Two passwords"><p>This test site asks for two different things. The first box, from your browser, wants the shared site password. The second, on the login page, wants your own TradeGrid login.</p></Row>
  <Row title="You cannot log in"><p>Use the same email address your invitation was made for. Allow cookies for this site. If you see “That sign-in expired”, go back to the login page and start again there.</p><div className="pt-2"><LoginLink className="btn" /></div></Row>
  <Row title="Your invitation does not open"><p>An invitation works once and runs out after a while. Ask the owner of the business for a new link.</p></Row>
  <Row title="A photo is missing"><p>On this test site photos stay on the phone that took them. Open TradeGrid on that phone, in the same browser.</p></Row>
  <Row title="Still stuck"><p>Ask the person who gave you access. We will add a support address here once one exists.</p><p>Inside TradeGrid, Help and Support answers questions for your role. The <Link className="link" to="/guides">product guides</Link> show the common tasks step by step.</p></Row></div></>;

export const About = () => <><PageMeta title="About" description="TradeGrid is an early-stage company connecting the fragmented software used by the skilled trades." />
  <section className="blueprint on-dark"><div className="grid lg:grid-cols-[1.3fr_1fr]"><div className="px-5 py-16 sm:px-8 lg:py-28 lg:pr-14 lg:pl-[max(3rem,calc((100vw-86rem)/2+3rem))]"><h1 className="display text-5xl sm:text-6xl xl:text-7xl">The trades run on ten apps and a notebook. We want to make it one.</h1><p className="mt-7 max-w-xl text-lg text-slate-100 sm:text-xl">TradeGrid’s mission is to connect the fragmented software that skilled trades depend on: the calendar, the photos, the invoices, the messages and the search for the next job.</p></div><div className="hero-photo h-80 overflow-hidden lg:h-auto"><Photo id="joists" eager sizes="(min-width: 1024px) 43vw, 100vw" className="size-full" /></div></div></section>
  <div className="bg-white"><Row title="Where we are"><p>TradeGrid is an early-stage startup. There are no customers to quote, no awards and no impressive numbers, so you will not find any on this site.</p><p>What exists is software you can try. Jobs, customers, scheduling, teams, the camera and invoices work. AI is simulated. The Marketplace and the Network run with fictional businesses only.</p></Row>
    <Row title="What we hold to"><ul className="divide-y divide-slate-300 border-y border-slate-300">{[['A person decides', 'AI may prepare work. It never books, sends or approves by itself.'], ['Say what is real', 'Every screen shows if something is simulated or only planned.'], ['Workers are not tracked', 'A work app has no business following people around.'], ['Money stays with the owner', 'Who may see prices is checked on the server, not hidden with a curtain.']].map(([h, t]) => <li key={h} className="py-4"><strong className="text-midnight">{h}.</strong> {t}</li>)}</ul></Row>
    <Row title="Manage. Connect. Grow."><p>First run the business well. Then work with people you trust. Then find the next opportunity. We are building in that order.</p><div className="pt-2"><Actions /></div></Row></div></>;

const Draft = ({ title, description, children }: { title: string; description: string; children: ReactNode }) => <><PageMeta title={title} description={description} /><Top title={title} /><div className="bg-white"><div className={`${wrap} pt-10`}><p role="note" className="max-w-3xl border-l-4 border-amber-500 bg-amber-50 p-5 text-amber-950"><strong>Draft, not legal advice and not in force.</strong> No lawyer has reviewed this text. It describes how the prototype works. A reviewed version must replace it before TradeGrid opens to the public.</p></div>{children}</div></>;
export const Privacy = () => <Draft title="Privacy, draft" description="Draft privacy information for the TradeGrid prototype. Not reviewed by a lawyer.">
  <Row title="What is stored"><p>Your name, email address and role. The jobs, customers, notes, costs and invoices your business enters. During the prototype, please enter made-up people only.</p></Row>
  <Row title="Login"><p>A separate sign-in service, Auth0, checks your login. TradeGrid keeps one cookie that remembers you are logged in, for up to seven days. There are no advertising or tracking cookies.</p></Row>
  <Row title="Location and camera"><p>Both are used only after you tap a button and allow it. Your position stays on your device and is not saved.</p></Row>
  <Row title="The demo"><p>The public demo keeps what you do in your browser’s memory until you leave or reload the page. It is not sent to us.</p></Row>
  <Row title="Still to be written"><p>How long records are kept, how to have them deleted, who the responsible company is, and how to contact it.</p></Row></Draft>;
export const Terms = () => <Draft title="Terms, draft" description="Draft terms for the TradeGrid prototype. Not reviewed by a lawyer.">
  <Row title="A prototype"><p>TradeGrid is being tested. Features can change or stop, and data may be lost. Do not use it as the only copy of anything important.</p></Row>
  <Row title="Who may use it"><p>People who were invited. Please do not share your login or the site password.</p></Row>
  <Row title="Price"><p>Nothing is sold and nobody is charged. Prices on this site are plans, not an offer.</p></Row>
  <Row title="AI results"><p>AI results are simulated. They are never a safety inspection, a diagnosis or professional advice. In an emergency, call your local emergency number.</p></Row>
  <Row title="Still to be written"><p>The responsible company, the governing law, liability, ending an account, and Marketplace rules.</p></Row></Draft>;

export const Credits = () => <><PageMeta title="Photo credits" description="Photographers and licences for the photographs on the TradeGrid website." /><Top title="Photo credits">The people in these photos have no connection to TradeGrid and do not endorse it.</Top><div className="bg-white"><div className={`${wrap} py-16`}><p className="max-w-3xl text-lg text-slate-700">The photographs were published on Flickr under the <a className="link" href="https://creativecommons.org/licenses/by/2.0/">Creative Commons Attribution 2.0</a> licence. We resized and compressed them, and pages show them cropped. All other pictures were drawn for TradeGrid.</p>
  <ul className="mt-10 grid grid-cols-2 gap-x-6 gap-y-10 md:grid-cols-3 lg:grid-cols-5">{(Object.keys(PHOTOS) as PhotoId[]).map(id => <li key={id} className="min-w-0"><Photo id={id} sizes="(min-width: 1024px) 18vw, 50vw" className="aspect-square w-full" /><p className="mt-3 font-semibold break-words">{PHOTOS[id].title}</p><p className="text-sm break-words text-slate-600">{PHOTOS[id].author}</p><p className="mt-1 text-sm"><a className="link" href={PHOTOS[id].source}>View original<span className="sr-only"> of {PHOTOS[id].title}</span></a></p></li>)}</ul></div></div></>;
