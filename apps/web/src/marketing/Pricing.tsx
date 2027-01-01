import { useState } from 'react';
import { Link } from 'react-router-dom';
import { Check, Minus } from 'lucide-react';
import { isEntitled, type Catalog } from '@tradegrid/shared';
import { priceLabel, useCatalog } from '../useCatalog';
import { INDUSTRIES } from './tradeData';
import { Closing, Faq, lead, PageMeta, StageTag, wrap } from './parts';

const FOR: Record<string, string> = { free: 'To try it on real jobs', starter: 'For a small crew with steady paperwork', essential: 'For businesses that live by the phone', business: 'For several crews', enterprise: 'For more people than that' };
/** Parts that do not depend on the plan. The AI rows below them come from the catalog. */
const EVERYWHERE = ['Jobs, customers and calendar', 'Team roles and permissions', 'TradeGrid Camera and Company Photos', 'Invoices, expenses and job profit'];
const UNIT: Record<string, [one: string, many: string]> = { inbox: ['message', 'messages'], invoice: ['invoice draft', 'invoice drafts'], receipt: ['receipt', 'receipts'], receptionist: ['minute', 'minutes'], vision: ['minute', 'minutes'] };
const count = (n: number | null) => (n === null ? 'Custom' : n.toLocaleString('en-CA'));

function Plans({ catalog }: { catalog: Catalog }) {
  const has = (plan: string, feature: string) => isEntitled(catalog.planFeatures, plan, feature);
  return <ul className="grid border border-slate-300 bg-white md:grid-cols-2 xl:grid-cols-[1fr_1fr_1.25fr_1fr_1fr]">{catalog.plans.map(p => <li key={p.id} data-plan={p.id} className={`flex flex-col border-b border-slate-300 p-7 last:border-b-0 xl:border-r xl:border-b-0 xl:last:border-r-0 ${p.id === 'essential' ? 'blueprint md:max-xl:col-span-2' : ''}`}><h2 className="text-xl font-bold">{p.name}</h2><p className={`xl:min-h-12 ${p.id === 'essential' ? 'text-slate-200' : 'text-slate-600'}`}>{FOR[p.id]}</p>
    <p className="mt-6 min-h-22"><span className="display block text-6xl">{priceLabel(p.monthly_price_cents)}</span>{p.monthly_price_cents !== null && <span className="mt-1 block">USD a month</span>}</p>
    <dl className="mt-8 space-y-3"><div><dt className="sr-only">Users</dt><dd><strong>{p.seat_limit === null ? 'Custom number of' : `Up to ${p.seat_limit}`}</strong> users</dd></div><div><dt className="sr-only">AI credits</dt><dd><strong>{count(p.base_ai_credits)}</strong> AI credits{p.base_ai_credits !== null && ' a month'}</dd></div></dl>
    <p className="mt-6">{catalog.features.every(f => has(p.id, f.id)) ? `All ${catalog.features.length} AI features, with AI Receptionist and Live Vision.` : `AI features: ${catalog.features.filter(f => has(p.id, f.id)).map(f => f.name).join(', ')}.`}</p></li>)}</ul>;
}
function Compare({ catalog }: { catalog: Catalog }) {
  const cell = (yes: boolean) => (yes ? <><Check aria-hidden size={20} className="mx-auto text-emerald-brand" /><span className="sr-only">Included</span></> : <><Minus aria-hidden size={20} className="mx-auto text-slate-400" /><span className="sr-only">Not included</span></>);
  return <div className="relative overflow-x-auto" tabIndex={0} role="region" aria-label="Plan comparison"><table className="w-full min-w-[46rem] border-collapse text-left"><thead><tr className="border-b-2 border-midnight"><th scope="col" className="py-4 pr-4 font-normal text-slate-600">What is included</th>{catalog.plans.map(p => <th scope="col" key={p.id} className="w-[14%] px-2 py-4 text-center text-lg font-bold">{p.name}</th>)}</tr></thead>
    <tbody className="[&_td]:px-2 [&_td]:py-3.5 [&_td]:text-center [&_th]:py-3.5 [&_th]:pr-4 [&_th]:font-medium [&_tr]:border-b [&_tr]:border-slate-300">
      <tr><th scope="row">Price a month, in USD</th>{catalog.plans.map(p => <td key={p.id}>{priceLabel(p.monthly_price_cents)}</td>)}</tr><tr><th scope="row">Users</th>{catalog.plans.map(p => <td key={p.id}>{count(p.seat_limit)}</td>)}</tr><tr><th scope="row">AI credits a month</th>{catalog.plans.map(p => <td key={p.id}>{count(p.base_ai_credits)}</td>)}</tr>
      {EVERYWHERE.map(name => <tr key={name}><th scope="row">{name}</th>{catalog.plans.map(p => <td key={p.id}>{cell(true)}</td>)}</tr>)}
      {catalog.features.map(f => <tr key={f.id}><th scope="row">{f.name} <StageTag stage="simulated" /></th>{catalog.plans.map(p => <td key={p.id}>{cell(isEntitled(catalog.planFeatures, p.id, f.id))}</td>)}</tr>)}
    </tbody></table></div>;
}
function Credits({ catalog }: { catalog: Catalog }) {
  const fixed = catalog.plans.filter(p => p.base_ai_credits !== null);
  const [id, setId] = useState('essential');
  const plan = fixed.find(p => p.id === id) ?? fixed[0]!;
  return <div className="grid gap-10 lg:grid-cols-[22rem_1fr]"><div><h2 className="display text-4xl sm:text-5xl">What an AI credit buys</h2><p className="mt-5 text-lg text-slate-700">Each plan comes with credits for AI work, shared by the whole business. Small tasks cost little. Talking and looking cost more, because they run by the minute.</p><p className="mt-4 text-slate-700">Credits start again each month. What is left over does not carry over.</p><p className="mt-4 font-semibold">Nothing uses credits today, because the AI is simulated.</p></div>
    <div><div role="group" aria-label="Plan" className="flex flex-wrap gap-2">{fixed.map(p => <button key={p.id} type="button" aria-pressed={p.id === plan.id} onClick={() => setId(p.id)} className="min-h-11 cursor-pointer rounded-sm border border-slate-400 bg-white px-4 font-semibold aria-pressed:border-midnight aria-pressed:bg-midnight aria-pressed:text-white">{p.name}</button>)}</div>
      <p className="mt-6" aria-live="polite">All {count(plan.base_ai_credits)} credits on {plan.name}, spent on one thing, would cover:</p>
      <dl className="mt-3">{catalog.rates.map(r => { const feature = catalog.features.find(f => f.id === r.feature_id)!; const unit = UNIT[r.feature_id] ?? [r.unit, `${r.unit}s`]; const yes = isEntitled(catalog.planFeatures, plan.id, r.feature_id); return <div key={r.feature_id} className="flex flex-wrap items-baseline justify-between gap-x-6 border-t border-slate-400 py-4"><dt><span className="block text-lg font-bold">{feature.name}</span><span className="text-slate-600">{r.credits_per_unit} {r.credits_per_unit === 1 ? 'credit' : 'credits'} per {unit[0]}</span></dt><dd className="text-right">{yes ? <><strong className="text-2xl tabular-nums">{Math.floor(plan.base_ai_credits! / r.credits_per_unit).toLocaleString('en-CA')}</strong> {unit[1]}</> : 'Starts on Essential'}</dd></div>; })}</dl></div></div>;
}
export default function Pricing() {
  const { catalog, error } = useCatalog();
  return <><PageMeta title="Pricing" description="TradeGrid plans in US dollars per month: Free, Starter, Essential, Business and Enterprise, with seats and AI credits." />
    <section className="bg-[#E4E7EC]"><div className={`${wrap} pt-14 pb-20 lg:pt-20`}><h1 className="display max-w-4xl text-5xl sm:text-6xl lg:text-7xl">One price for the crew. Not one per person.</h1><p className={`${lead} mt-6 max-w-2xl`}>Jobs, photos and invoices are on every plan. Bigger plans add people and AI. Plans are not on sale yet, so nobody is charged today.</p>
      <div className="mt-12 min-h-[24rem]">{error ? <p role="alert" className="notice-error">{error}</p> : catalog ? <Plans catalog={catalog} /> : <p role="status">Loading the plans…</p>}</div></div></section>
    {catalog && <><section className="bg-white"><div className={`${wrap} py-20`}><h2 className="display text-4xl sm:text-5xl">Side by side</h2><p className="mt-3 text-slate-600 sm:hidden">Swipe the table sideways to see every plan.</p><div className="h-8" /><Compare catalog={catalog} /></div></section>
      <section className="bg-[#F5F7FA]"><div className={`${wrap} grid gap-10 py-20 lg:grid-cols-[22rem_1fr]`}><h2 className="display text-4xl sm:text-5xl">Who counts as a user</h2><div className="grid gap-8 text-lg sm:grid-cols-3">{[['Counts', 'Everyone with an active login: the owner, managers and employees. A waiting invitation holds a seat too.'], ['Does not count', 'Customers, and people you have deactivated. Their past work stays.'], ['When you are full', 'You cannot add another person until you free a seat. Nobody is locked out, and no extra charge appears.']].map(([h, t]) => <div key={h} className="border-t-4 border-midnight pt-4"><h3 className="font-bold">{h}</h3><p className="mt-2 text-slate-700">{t}</p></div>)}</div></div></section>
      <section className="bg-[#E4E7EC]"><div className={`${wrap} py-20`}><Credits catalog={catalog} /></div></section>
      <section className="bg-white"><div className={`${wrap} py-20`}><h2 className="display text-4xl sm:text-5xl">Where we would start, by trade</h2><ul className="mt-10 grid gap-x-12 lg:grid-cols-2">{INDUSTRIES.map(i => <li key={i.id} className="grid gap-1 border-t border-slate-300 py-6 sm:grid-cols-[11rem_1fr] sm:gap-6"><div><h3 className="text-2xl font-bold"><Link className="underline-offset-4 hover:underline" to={`/industries/${i.id}`}>{i.name}</Link></h3><p className="font-semibold">{catalog.plans.find(p => p.id === i.plan.id)?.name}</p></div><p className="text-slate-700">{i.plan.why}</p></li>)}</ul></div></section></>}
    <section className="bg-[#F5F7FA]"><div className={`${wrap} grid gap-10 py-20 lg:grid-cols-[22rem_1fr]`}><h2 className="display text-4xl sm:text-5xl">Pricing questions</h2><Faq items={[
      ['Can I buy a plan today?', 'No. Billing is not switched on, and no card is asked for anywhere. The plans you see in the app are demonstrations.'],
      ['Is there a discount for paying yearly?', 'Nothing has been decided. The prices here are per month.'],
      ['What does the Marketplace cost?', 'A 5% commission on work booked through it. On a $200 service that is $10, and the business receives $190 before any other costs that apply. Today the Marketplace is a simulation, so nothing is charged.'],
      ['How much photo storage do I get?', 'Not decided yet, so no number is promised here.'],
      ['What happens when AI credits run out?', 'AI features stop until the next month. Jobs, photos and invoices keep working.'],
      ['How does Enterprise work?', 'Price, users and credits are agreed with you. There is no sales desk yet.']]} /></div></section>
    <Closing pricing={false} /></>;
}
