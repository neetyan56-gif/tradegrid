import { useEffect, useState } from 'react';
import type { Dashboard as DashboardData, Financials } from '@tradegrid/shared';
import { api, useSession } from './session';
import { TRADE_ICONS } from './trades';

export default function Dashboard() {
  const { session } = useSession();
  // shortcut: opens the oldest workspace, add a switcher when invitations let people join several
  const { id, role } = session!.workspaces[0]!;
  const [data, setData] = useState<DashboardData | null>(null);
  const [financials, setFinancials] = useState<Financials | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let active = true;
    const fail = (e: unknown) => { if (active) setError((e as Error).message); };
    api<DashboardData>(`/workspaces/${id}/dashboard`).then(d => { if (active) setData(d); }, fail);
    if (role === 'owner') api<Financials>(`/workspaces/${id}/financials`).then(f => { if (active) setFinancials(f); }, fail);
    return () => { active = false; };
  }, [id, role]);

  if (error) return <p role="alert" className="notice-error">{error}</p>;
  if (!data) return <p role="status">Loading your dashboard…</p>;
  const { workspace, subscription, credits, features } = data;
  const Icon = Object.entries(TRADE_ICONS).find(([trade]) => trade === workspace.trade_name.toLowerCase())?.[1];
  const money = (cents: number, currency: string) => new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(cents / 100);
  const enabled = features.filter(f => f.enabled);
  return <>
    <div className="flex flex-wrap items-center gap-4">{Icon && <span className="grid size-14 place-items-center rounded-xl bg-midnight text-emerald-400"><Icon aria-hidden /></span>}
      <div className="min-w-0"><h1 className="text-3xl font-bold break-words">{workspace.name}</h1><p className="text-slate-600">{[workspace.trade_name, workspace.service_area].filter(Boolean).join(' · ')}</p></div></div>
    {subscription.status === 'demo' && <p className="notice mt-6">Demo subscription. No payment has been taken.</p>}

    <div className="mt-6 grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      <article className="card p-5"><h2 className="text-sm text-slate-600">Plan</h2><p className="mt-2 text-2xl font-bold">{subscription.plan_name}</p><p className="mt-1 text-sm">{subscription.seat_limit === null ? `${data.seatsUsed} active` : `${data.seatsUsed} of ${subscription.seat_limit}`} users</p></article>
      <article className="card p-5"><h2 className="text-sm text-slate-600">AI credits left</h2><p className="mt-2 text-2xl font-bold">{credits ? (credits.granted - credits.reserved - credits.spent).toLocaleString() : 'Custom'}</p><p className="mt-1 text-sm">{credits ? `of ${credits.granted.toLocaleString()} until ${new Date(credits.period_end).toLocaleDateString(undefined, { timeZone: workspace.timezone })}` : 'Agreed with your plan'}</p></article>
      {role === 'owner' && <article className="card p-5"><h2 className="text-sm text-slate-600">Revenue received</h2><p className="mt-2 text-2xl font-bold">{!financials ? '…' : financials.revenue.length ? financials.revenue.map(r => money(r.cents, r.currency)).join(' + ') : money(0, workspace.currency)}</p><p className="mt-1 text-sm">Only you, the owner, can see this.</p></article>}
    </div>

    <section className="card mt-6 p-5"><h2 className="font-bold">Your features</h2>
      {enabled.length === 0 && <p className="mt-2 text-sm text-slate-600">No features are turned on.</p>}
      <ul className="mt-3 space-y-4">{enabled.map(f => <li key={f.id}>
        <div className="flex justify-between gap-4 text-sm"><span className="font-semibold">{f.name}</span>{credits && <span>{f.allocated.toLocaleString()} credits</span>}</div>
        {credits && <div aria-hidden className="mt-1.5 h-2 rounded-full bg-slate-200"><div className="h-full rounded-full bg-emerald-brand" style={{ width: `${f.allocated / credits.granted * 100}%` }} /></div>}
      </li>)}</ul>
      <p className="mt-4 text-sm text-slate-600">Credits are shared to suit {workspace.trade_name.toLowerCase() === 'hvac' ? 'HVAC' : workspace.trade_name.toLowerCase()} businesses. These AI tools are still being built, so no credits are being used.</p>
    </section>
  </>;
}
