import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Growth } from '@tradegrid/shared';
import { useBusiness } from './business';
import { exact, money } from './format';
import { useApi } from './session';
import { DemoTag, Loaded, PageHeader, Panel, PanelLink } from './ui';

const Figure = ({ to, n, label, note }: { to: string; n: number; label: string; note?: ReactNode }) => <li><Link to={to} className="flex items-baseline gap-4 px-5 py-3.5 hover:bg-slate-50 focus-visible:-outline-offset-4"><span className={`w-10 shrink-0 text-right text-2xl font-bold tabular-nums ${n ? '' : 'text-slate-500'}`}>{n}</span><span className="text-sm"><span className="font-medium">{label}</span>{note && <span className="block text-slate-600">{note}</span>}</span></Link></li>;
/** Each step is part of the one before, drawn to the same scale. */
function Steps({ r }: { r: Growth['requests'] }) {
  const steps = [['Requests received', r.total], ['Accepted', r.accepted], ['Became a job', r.jobs]] as const;
  return <ol className="space-y-4 text-sm">{steps.map(([label, n]) => <li key={label}><div className="flex justify-between gap-4"><span>{label}</span><span className="font-semibold tabular-nums">{n}</span></div><div aria-hidden className="mt-1.5 h-2.5 rounded-sm bg-slate-100"><div className="h-full rounded-sm bg-emerald-brand" style={{ width: `${r.total ? (n / r.total) * 100 : 0}%` }} /></div></li>)}</ol>;
}
export default function GrowthPage() {
  const { path } = useBusiness();
  const state = useApi<Growth>(path('/marketplace/growth'));
  return <><PageHeader title={<span className="flex flex-wrap items-center gap-3">Growth<DemoTag /></span>} intro="What the Marketplace and the Network brought to your business, counted from records saved in this workspace." />
    <p className="notice mb-5">Most of these records are fictional. TradeGrid does not measure profile views or visitors, so you will not find any here.</p>
    <Loaded state={state} what="growth">{g => <>
      {!g.hasProfile && <p className="notice mb-5"><Link className="link" to="/app/marketplace/profile">Write your public profile</Link> first. Services and connections need it.</p>}
      <div className="grid items-start gap-5 lg:grid-cols-2">
        <section className="overflow-hidden rounded-xl bg-midnight p-5 text-white sm:p-7 lg:col-span-2"><div className="grid items-end gap-8 md:grid-cols-[1fr_1.4fr]"><div><h2 className="text-sm">You would receive</h2><p className="mt-1 text-4xl font-bold tabular-nums sm:text-5xl">{exact(g.commission.net, g.currency)}</p><p className="mt-2 max-w-prose text-sm text-slate-200">From {g.commission.count} accepted {g.commission.count === 1 ? 'request' : 'requests'} with a price, before any other costs that apply. A simulation: nobody paid.</p></div>
          <div><div aria-hidden className="flex h-4 gap-0.5 overflow-hidden rounded-sm">{g.commission.gross > 0 ? <><span className="grow-[95] bg-emerald-brand" /><span className="grow-[5] bg-amber-400" /></> : <span className="grow bg-white/20" />}</div><dl className="mt-3 space-y-1.5 text-sm">{([['Agreed prices', g.commission.gross, ''], ['TradeGrid commission, 5%', g.commission.commission, 'bg-amber-400'], ['You receive', g.commission.net, 'bg-emerald-brand']] as const).map(([k, v, c]) => <div key={k} className="flex items-center gap-2.5"><span aria-hidden className={`size-2.5 rounded-[2px] ${c}`} /><dt>{k}</dt><dd className="ml-auto font-semibold tabular-nums">{exact(v, g.currency)}</dd></div>)}</dl>{(g.commission.unpriced > 0 || g.commission.otherCurrencies) && <p className="mt-3 text-sm text-slate-200">{g.commission.unpriced > 0 && `${g.commission.unpriced} accepted without a price. `}{g.commission.otherCurrencies && `Only amounts in ${g.currency} are added up.`}</p>}</div></div></section>
        <Panel title="From request to job" action={<PanelLink to="/app/marketplace/requests">Open requests</PanelLink>}><Steps r={g.requests} />{g.requests.waiting > 0 && <p className="mt-4 text-sm"><Link className="link" to="/app/marketplace/requests">{g.requests.waiting} waiting for your answer</Link></p>}</Panel>
        <Panel title="Your presence" flush><ul className="divide-y divide-slate-100 border-t border-slate-100"><Figure to="/app/marketplace/listings" n={g.listings.active} label={g.listings.active === 1 ? 'active service' : 'active services'} note={`${g.listings.total} in total`} /><Figure to="/app/network" n={g.connections} label={g.connections === 1 ? 'professional connection' : 'professional connections'} note={g.invitations > 0 && `${g.invitations} waiting for your answer`} /></ul></Panel>
        <Panel title="Referrals" flush><ul className="divide-y divide-slate-100 border-t border-slate-100"><Figure to="/app/network/referrals" n={g.referrals.received} label="sent to you" note={g.referrals.waiting > 0 && `${g.referrals.waiting} waiting for your answer`} /><Figure to="/app/network/referrals" n={g.referrals.sent} label="sent by you" /><Figure to="/app/network/referrals" n={g.referrals.accepted} label="accepted, by you or by others" /></ul></Panel>
        <Panel title="Subcontracting" flush><ul className="divide-y divide-slate-100 border-t border-slate-100"><Figure to="/app/network/opportunities?show=others" n={g.opportunities.open} label="open from other businesses" /><Figure to="/app/network/opportunities?show=mine" n={g.opportunities.posted} label="posted by you" /><Figure to="/app/network/opportunities?show=others" n={g.opportunities.interested} label="you offered to do" note={g.opportunities.chosen > 0 && `${g.opportunities.chosen} went to you`} /></ul></Panel>
      </div></>}</Loaded></>;
}
/** The short version on the dashboard. Left out where the prototype does not exist. */
export function GrowthPanel() {
  const { path } = useBusiness();
  const { data: g } = useApi<Growth>(path('/marketplace/growth'));
  if (!g) return null;
  const waiting = [[g.requests.waiting, 'service request', '/app/marketplace/requests'], [g.invitations, 'connection request', '/app/network'], [g.referrals.waiting, 'referral', '/app/network/referrals']] as const;
  return <Panel title="Marketplace and Network" action={<PanelLink to="/app/growth">See growth</PanelLink>}>{g.hasProfile ? <><ul className="space-y-2 text-sm">{waiting.map(([n, what, to]) => <li key={what} className="flex justify-between gap-4"><Link className="inline-block py-0.5 underline-offset-4 first-letter:uppercase hover:underline" to={to}>{n === 1 ? what : `${what}s`} waiting</Link><span className="font-semibold tabular-nums">{n}</span></li>)}</ul><p className="mt-4 border-t border-slate-200 pt-3 text-sm text-slate-600">{g.listings.active} active {g.listings.active === 1 ? 'service' : 'services'}, {g.connections} {g.connections === 1 ? 'connection' : 'connections'}. Simulated commission: {money(g.commission.commission, g.currency)}.</p></>
    : <p className="text-sm text-slate-600">Show what you do to other trades. <Link className="link" to="/app/marketplace/profile">Write your public profile</Link></p>}</Panel>;
}
