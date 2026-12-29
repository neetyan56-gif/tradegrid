import { useEffect, useState } from 'react';
import { NavLink, Route, Routes, Link } from 'react-router-dom';
import { LayoutDashboard, BriefcaseBusiness, Store, Network, Settings, Grid2X2 } from 'lucide-react';
import type { Catalog } from '@tradegrid/shared';
const navigation = [
  { to: '/app', label: 'Overview', icon: LayoutDashboard },
  { to: '/app/jobs', label: 'Manage', icon: BriefcaseBusiness },
  { to: '/marketplace', label: 'Marketplace', icon: Store },
  { to: '/network', label: 'Network', icon: Network },
  { to: '/onboarding', label: 'Onboarding', icon: Settings },
];
function useCatalog() {
  const [catalog, setCatalog] = useState<Catalog | null>(null);
  const [error, setError] = useState('');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/v1/catalog', { signal: controller.signal })
      .then(r => { if (!r.ok) throw new Error('API unavailable'); return r.json() as Promise<Catalog>; })
      .then(setCatalog).catch(e => { if (!controller.signal.aborted) setError(String(e)); });
    return () => controller.abort();
  }, []);
  return {catalog,error};
}
function Overview() {
  const {catalog,error} = useCatalog();
  return <><p className="text-sm font-semibold text-emerald-700">DEVELOPMENT WORKSPACE</p><h1 className="mt-2 text-3xl font-bold">Welcome to TradeGrid</h1><p className="mt-2 text-slate-600">Manage your business. Connect with professionals. Grow your reach.</p>
    <div className="mt-6 grid gap-4 sm:grid-cols-3">{[{label:'Industries',value:catalog?.trades.length},{label:'Subscription plans',value:catalog?.plans.length},{label:'Core pillars',value:3}].map(m=><article key={m.label} className="rounded-xl border border-slate-200 bg-white p-5"><p className="text-sm text-slate-600">{m.label}</p><p className="mt-3 text-3xl font-bold">{m.value ?? '—'}</p></article>)}</div>
    <section className="mt-6 rounded-xl border border-slate-200 bg-white p-5"><h2 className="font-bold">Backend connection</h2><p role="status" className="mt-2 text-sm">{error ? 'Disconnected: start the Worker and apply database migrations.' : catalog ? 'Connected · Live D1 catalog loaded' : 'Connecting to local API…'}</p><p className="mt-3 text-sm text-slate-500">No private business records are exposed. Authentication and jobs are future missions.</p><Link className="mt-4 inline-block rounded-lg bg-emerald-700 px-4 py-2 font-semibold text-white" to="/onboarding">Explore onboarding</Link></section></>;
}
function Onboarding() {
  const {catalog,error} = useCatalog();
  const [trade,setTrade] = useState('');
  return <><h1 className="text-3xl font-bold">Trade-specific onboarding</h1><p className="mt-2 text-slate-600">Preview your industry. Nothing is saved yet.</p><label className="mt-6 block font-medium" htmlFor="trade">Select your trade</label><select id="trade" className="mt-2 w-full max-w-sm rounded-lg border bg-white p-3" value={trade} onChange={e=>setTrade(e.target.value)} disabled={!catalog}><option value="">Choose an industry</option>{catalog?.trades.map(t=><option key={t.id} value={t.id}>{t.name}</option>)}</select>{error && <p role="alert">API unavailable. Start the local Worker.</p>}{trade && <p className="mt-3 text-sm">Selected: {catalog?.trades.find(t=>t.id===trade)?.name}. Dynamic entitlements are planned for Mission 03.02.</p>}<h2 className="mt-8 text-xl font-semibold">Subscription catalog (USD)</h2><div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">{catalog?.plans.map(p=><article key={p.id} className="rounded-xl border bg-white p-4"><h3 className="font-semibold">{p.name}</h3><p className="mt-2 text-2xl font-bold">{p.monthly_price_cents===null?'Custom':`$${p.monthly_price_cents/100}/mo`}</p><p className="text-sm text-slate-600">{p.seat_limit===null?'Custom seats':`${p.seat_limit} users`}</p></article>)}</div></>;
}
function Placeholder({name}:{name:string}) { return <><h1 className="text-3xl font-bold">{name}</h1><p className="mt-3 text-slate-600">Module reserved for a future development mission. No live transactions or private records.</p></>; }
export default function App(){return <div className="min-h-screen md:flex"><aside className="bg-midnight p-5 text-white md:min-h-screen md:w-60 md:shrink-0"><Link to="/app" className="flex items-center gap-2 text-xl font-bold"><Grid2X2 className="text-emerald-400"/>TradeGrid</Link><p className="mt-1 text-xs text-slate-300">Manage. Connect. Grow.</p><nav aria-label="Main navigation" className="mt-8 flex flex-wrap gap-2 md:flex-col">{navigation.map(({to,label,icon:Icon})=><NavLink key={to} to={to} end={to==='/app'} className={({isActive})=>`flex items-center gap-3 rounded-lg px-3 py-2 text-sm ${isActive?'bg-emerald-700 text-white':'text-slate-200 hover:bg-white/10'}`}><Icon size={18}/>{label}</NavLink>)}</nav><p className="mt-8 text-xs text-slate-300">v0.1.0 · Local prototype</p></aside><main className="min-w-0 flex-1 p-5 md:p-9"><Routes><Route path="/" element={<Overview/>}/><Route path="/app" element={<Overview/>}/><Route path="/onboarding" element={<Onboarding/>}/><Route path="/app/jobs" element={<Placeholder name="Manage jobs"/>}/><Route path="/marketplace" element={<Placeholder name="Marketplace"/>}/><Route path="/network" element={<Placeholder name="Professional network"/>}/><Route path="*" element={<Placeholder name="Page not found"/>}/></Routes></main></div>;}
